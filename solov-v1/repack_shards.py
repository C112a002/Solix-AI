#!/usr/bin/env python3
"""Repack ONNX external-data tensors into Transformers.js shard files.

The input ONNX protobuf may reference one or many external-data files. ONNX
metadata is used to load those tensors; source files must not be byte-concatenated
unless they are known byte-chunks of one original data file.

Usage:
  python repack_shards.py <model_dir> [proto_name] [--config CONFIG_PATH]

The output shard count is written to config.json when it exists next to
model_dir's parent (or to the explicitly supplied config path).
"""
import argparse
import json
import os
import re
import tempfile

import onnx
from onnx import TensorProto

# Target size for packing tensors. A single tensor may exceed this target because
# ONNX external_data stores each tensor in one file; never exceed GitHub's 100 MB
# per-file limit, even for such an indivisible tensor.
SHARD_CAP = 48 * 1024 * 1024
GITHUB_FILE_LIMIT = 100_000_000


def _set_external_data(tensor, location, offset, length):
    for field in (
        "float_data",
        "int32_data",
        "string_data",
        "int64_data",
        "raw_data",
        "double_data",
        "uint64_data",
    ):
        tensor.ClearField(field)
    tensor.data_location = TensorProto.EXTERNAL
    del tensor.external_data[:]
    for key, value in (
        ("location", location),
        ("offset", str(offset)),
        ("length", str(length)),
    ):
        entry = tensor.external_data.add()
        entry.key = key
        entry.value = value


def _validate_model(proto_path, expected_shards):
    # Loading external data into TensorProto.raw_data clears its external_data
    # metadata, so inspect references before loading the tensor bytes.
    metadata_model = onnx.load(proto_path, load_external_data=False)

    locations = set()
    base_dir = os.path.dirname(proto_path)
    for tensor in metadata_model.graph.initializer:
        metadata = {entry.key: entry.value for entry in tensor.external_data}
        location = metadata.get("location")
        if tensor.data_location != TensorProto.EXTERNAL or not location:
            raise ValueError(f"Initializer {tensor.name!r} is not externalized")
        if os.path.isabs(location) or ".." in location.split(os.sep):
            raise ValueError(f"Unsafe external-data location: {location!r}")
        data_path = os.path.join(base_dir, location)
        if not os.path.isfile(data_path):
            raise FileNotFoundError(f"Missing external-data file: {data_path}")
        offset = int(metadata.get("offset", "0"))
        length = int(metadata.get("length", "0"))
        if offset < 0 or length < 0 or offset + length > os.path.getsize(data_path):
            raise ValueError(
                f"Invalid external-data range for {tensor.name!r}: "
                f"offset={offset}, length={length}, file={location!r}"
            )
        locations.add(location)

    if len(locations) != expected_shards:
        raise ValueError(
            f"Expected {expected_shards} referenced shards, found {len(locations)}"
        )

    # Resolve every referenced range and run ONNX's structural checker.
    loaded_model = onnx.load(proto_path, load_external_data=True)
    onnx.checker.check_model(loaded_model)
    return loaded_model


def _stage_config(config_path, proto_name, shard_count, staging_dir):
    if not config_path:
        return None
    with open(config_path, "r", encoding="utf-8") as stream:
        config = json.load(stream)
    js_config = config.setdefault("transformers.js_config", {})
    shard_config = js_config.setdefault("use_external_data_format", {})
    if not isinstance(shard_config, dict):
        raise ValueError("config transformers.js_config.use_external_data_format must be an object")
    shard_config[proto_name] = shard_count

    staged_path = os.path.join(staging_dir, "config.json")
    with open(staged_path, "w", encoding="utf-8", newline="\n") as stream:
        json.dump(config, stream, indent=2, ensure_ascii=False)
        stream.write("\n")
    return staged_path


def main(model_dir, proto_name="model_quantized.onnx", config_path=None):
    model_dir = os.path.abspath(model_dir)
    proto_path = os.path.join(model_dir, proto_name)
    if not os.path.isfile(proto_path):
        raise FileNotFoundError(f"ONNX model not found: {proto_path}")

    if config_path is None:
        candidate = os.path.join(os.path.dirname(model_dir), "config.json")
        config_path = candidate if os.path.isfile(candidate) else None
    elif not os.path.isabs(config_path):
        config_path = os.path.abspath(config_path)

    # ONNX resolves each tensor's external_data location/offset/length here.
    model = onnx.load(proto_path, load_external_data=True)
    tensors = []
    for tensor in model.graph.initializer:
        raw = onnx.numpy_helper.to_array(tensor).tobytes(order="C")
        if len(raw) > GITHUB_FILE_LIMIT:
            raise ValueError(
                f"Tensor {tensor.name!r} is {len(raw)} bytes, over GitHub's "
                f"{GITHUB_FILE_LIMIT}-byte file limit; split or store it with LFS."
            )
        tensors.append((tensor, raw))
    if not tensors:
        raise ValueError(f"No initializers found in {proto_path}")

    # First-fit decreasing. A tensor larger than SHARD_CAP is kept intact in its
    # own shard; ONNX external_data does not allow one tensor to span files.
    tensors.sort(key=lambda item: -len(item[1]))
    shards = []  # [bytearray, [(tensor, offset, length)]]
    for tensor, raw in tensors:
        placed = False
        for shard in shards:
            if len(shard[0]) + len(raw) <= SHARD_CAP:
                offset = len(shard[0])
                shard[0].extend(raw)
                shard[1].append((tensor, offset, len(raw)))
                placed = True
                break
        if not placed:
            shards.append([bytearray(raw), [(tensor, 0, len(raw))]])

    shard_names = [
        f"{proto_name}_data" if index == 0 else f"{proto_name}_data_{index}"
        for index in range(len(shards))
    ]

    # Stage all files and validate the staged protobuf before touching outputs.
    with tempfile.TemporaryDirectory(prefix=".repack-", dir=model_dir) as staging_dir:
        for name, (data, entries) in zip(shard_names, shards):
            if len(data) > GITHUB_FILE_LIMIT:
                raise ValueError(f"Shard {name} exceeds GitHub's 100 MB file limit")
            with open(os.path.join(staging_dir, name), "wb") as stream:
                stream.write(data)
            for tensor, offset, length in entries:
                _set_external_data(tensor, name, offset, length)
            print(f"{name}: {len(data)} bytes, {len(entries)} tensors")

        staged_proto = os.path.join(staging_dir, proto_name)
        onnx.save_model(model, staged_proto)
        _validate_model(staged_proto, len(shard_names))
        staged_config = _stage_config(
            config_path, proto_name, len(shard_names), staging_dir
        )

        # Publish data first and the protobuf last, so it never points at a shard
        # that has not yet been written. Stale shards are removed after publishing.
        for name in shard_names:
            os.replace(os.path.join(staging_dir, name), os.path.join(model_dir, name))
        os.replace(staged_proto, proto_path)
        if staged_config:
            os.replace(staged_config, config_path)

    shard_pattern = re.compile(re.escape(proto_name) + r"_data(?:_\d+)?$")
    keep = set(shard_names)
    for filename in os.listdir(model_dir):
        if shard_pattern.fullmatch(filename) and filename not in keep:
            os.remove(os.path.join(model_dir, filename))

    _validate_model(proto_path, len(shard_names))
    if config_path:
        with open(config_path, "r", encoding="utf-8") as stream:
            config = json.load(stream)
        actual = config["transformers.js_config"]["use_external_data_format"].get(proto_name)
        if actual != len(shard_names):
            raise ValueError(
                f"config declares {actual} shards for {proto_name}, "
                f"but the model uses {len(shard_names)}"
            )

    print(f"Verified {proto_name}: {len(shard_names)} tensor shards")
    return len(shard_names)


def parse_args():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("model_dir", nargs="?", default=".")
    parser.add_argument("proto_name", nargs="?", default="model_quantized.onnx")
    parser.add_argument("--config", dest="config_path")
    return parser.parse_args()


if __name__ == "__main__":
    args = parse_args()
    main(args.model_dir, args.proto_name, args.config_path)
