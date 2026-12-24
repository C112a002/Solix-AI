#!/usr/bin/env python3
"""把 Solov v1 ONNX 權重重新打包成 Transformers.js 瀏覽器端可載入的分片格式。

Transformers.js 把每個 external data 分片當獨立檔案傳給 ONNX Runtime，
模型描述檔必須逐張量指向正確的分片檔名與該檔內的偏移量；單純把單一
data 檔切成數片（byte-split）會讓偏移量對不上而報 Out of bounds。

用法：python repack_shards.py <model_dir>
model_dir 內需有 model_quantized.onnx 與單一 model_quantized.onnx_data
（或已分片的檔案，腳本會先讀出全部張量再重新分配）。
輸出：同目錄的 model_quantized.onnx 與 model_quantized.onnx_data[_N] 分片，
每片上限約 48 MB（GitHub 單檔 100 MB 限制內，由 Actions commit）。
"""
import os
import sys

import onnx
from onnx import TensorProto

SHARD_CAP = 48 * 1024 * 1024


def main(model_dir, proto_name="model_quantized.onnx"):
    proto_path = os.path.join(model_dir, proto_name)
    model = onnx.load(proto_path, load_external_data=True)

    tensors = []
    for t in model.graph.initializer:
        raw = onnx.numpy_helper.to_array(t).tobytes()
        tensors.append((t, raw))
    tensors.sort(key=lambda x: -len(x[1]))

    # best-fit decreasing bin packing
    shards = []  # list of [bytearray, [(tensor, offset, length)]]
    for t, raw in tensors:
        placed = False
        for shard in shards:
            if len(shard[0]) + len(raw) <= SHARD_CAP:
                offset = len(shard[0])
                shard[0] += raw
                shard[1].append((t, offset, len(raw)))
                placed = True
                break
        if not placed:
            shards.append([bytearray(raw), [(t, 0, len(raw))]])

    for i, (data, entries) in enumerate(shards):
        name = f"{proto_name}_data" if i == 0 else f"{proto_name}_data_{i}"
        with open(os.path.join(model_dir, name), "wb") as f:
            f.write(data)
        for t, offset, length in entries:
            t.ClearField("raw_data")
            t.data_location = TensorProto.EXTERNAL
            del t.external_data[:]
            for key, value in (("location", name), ("offset", str(offset)),
                               ("length", str(length))):
                entry = t.external_data.add()
                entry.key = key
                entry.value = value
        print(name, len(data), "bytes,", len(entries), "tensors")

    onnx.save_model(model, proto_path)
    print("shards:", len(shards))
    return len(shards)


if __name__ == "__main__":
    main(
        sys.argv[1] if len(sys.argv) > 1 else ".",
        sys.argv[2] if len(sys.argv) > 2 else "model_quantized.onnx",
    )
