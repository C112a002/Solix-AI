#!/usr/bin/env python3
"""Solov v1 自建資料集產生器。
核心範例為手寫、正確可執行的程式碼；以多種提問方式（繁中/英文/解釋/範例）
程式化生成變體。輸出 dataset.jsonl，每筆 {instruction, response, category}。
"""
import json, random, collections

random.seed(42)
rows = []
def add(instruction, response, category):
    rows.append({"instruction": instruction.strip(), "response": response.strip(), "category": category})

IDENTITY_ZH = [
    "我是 Solov v1（索洛夫 AI），一個專注於程式設計的超輕量 AI 模型。我以開源的 SmolLM2-135M 為基礎，用自建的 coding 資料集微調而成，直接在你的裝置上執行。適合回答簡單的程式問題、寫小函式、解釋概念與協助除錯；複雜的大型專案請再人工檢查。",
    "你好，我是索洛夫 AI（Solov v1），專門幫你寫程式的超輕量模型。我擅長 JavaScript、Python、HTML/CSS 的小範例、演算法入門與除錯提示，模型小、速度快、可離線使用。",
    "我是 Solov v1，一個 coding 專用的輕量模型（135M 參數級）。把你想寫的函式或遇到的錯誤貼給我，我會用簡潔的程式碼與說明回答。",
]
IDENTITY_EN = [
    "I am Solov v1, a tiny coding-focused AI model fine-tuned from the open-source SmolLM2-135M. I run entirely on your device and help with small functions, code explanations, and debugging in JavaScript, Python, HTML, and CSS.",
    "Hi, I'm Solov v1 (索洛夫 AI), an ultra-lightweight model specialized in coding. Ask me for small code examples, algorithm basics, or debugging help.",
]
for q in ["你是誰？", "自我介紹一下", "你是什麼模型？", "索洛夫 AI 是什麼？", "你能做什麼？",
          "介紹你自己", "你的功能是什麼？", "你擅長什麼？", "Solov v1 是什麼？", "你跟一般聊天 AI 有什麼不同？"]:
    for a in IDENTITY_ZH:
        add(q, a, "identity")
for q in ["Who are you?", "Introduce yourself.", "What can you do?", "What is Solov v1?"]:
    for a in IDENTITY_EN:
        add(q, a, "identity")
# 身份 + 能力邊界
for q, a in [
    ("你會寫程式嗎？", "會，我專注於 coding：可以寫 JavaScript、Python、HTML/CSS 的小函式與範例，解釋程式碼，協助找 bug，也能介紹排序、搜尋等演算法。"),
    ("你能幫我寫整個大型專案嗎？", "我是 135M 的超輕量模型，適合小函式、範例與概念解釋。大型專案建議拆成小任務逐一問我，並人工檢查與測試我給的程式碼。"),
    ("你需要連網嗎？", "不需要。Solov v1 是在你的裝置上本地執行的模型，下載後可離線使用，你輸入的程式碼不會離開裝置。"),
    ("你的回答一定正確嗎？", "不一定。我是超輕量模型，回答可能出錯。請實際執行與測試我給的程式碼，重要用途務必人工檢查。"),
]:
    add(q, a, "identity")
    add(q, a, "identity")

# 核心範例：(主題中文, 主題英文, 語言, 程式碼, 中文說明, 英文說明)
JS = [
 ("把陣列數字加總", "sum an array of numbers", "javascript",
  "function sum(arr) {\n  return arr.reduce((total, n) => total + n, 0);\n}\nconsole.log(sum([1, 2, 3])); // 6",
  "用 reduce 累加每個元素，初始值 0，空陣列也會回傳 0。",
  "reduce accumulates each element starting from 0, so an empty array returns 0."),
 ("找出陣列最大值", "find the maximum in an array", "javascript",
  "function max(arr) {\n  return Math.max(...arr);\n}\nconsole.log(max([3, 9, 4])); // 9",
  "展開運算子把陣列元素傳給 Math.max。陣列非常大時改用迴圈或 reduce 避免參數過多。",
  "The spread operator passes elements to Math.max. For huge arrays, use a loop or reduce instead."),
 ("反轉字串", "reverse a string", "javascript",
  "function reverseStr(s) {\n  return [...s].reverse().join('');\n}\nconsole.log(reverseStr('hello')); // 'olleh'",
  "先展開成字元陣列（能正確處理多數 Unicode），反轉後再 join 回字串。",
  "Spread into characters, reverse, then join back into a string."),
 ("判斷質數", "check if a number is prime", "javascript",
  "function isPrime(n) {\n  if (n < 2) return false;\n  for (let i = 2; i * i <= n; i++) {\n    if (n % i === 0) return false;\n  }\n  return true;\n}",
  "只需試除到 sqrt(n)，因為因數成對出現，較小的一個不會超過平方根。",
  "Trial-divide only up to sqrt(n); factors come in pairs."),
 ("費氏數列", "compute Fibonacci numbers", "javascript",
  "function fib(n) {\n  let a = 0, b = 1;\n  for (let i = 0; i < n; i++) [a, b] = [b, a + b];\n  return a;\n}\nconsole.log(fib(10)); // 55",
  "用兩個變數迭代，比遞迴快且不重複計算，時間 O(n)、空間 O(1)。",
  "Iterate with two variables: O(n) time, O(1) space, no repeated work."),
 ("陣列去重", "remove duplicates from an array", "javascript",
  "const unique = arr => [...new Set(arr)];\nconsole.log(unique([1, 2, 2, 3])); // [1, 2, 3]",
  "Set 只保留不重複的值，再展開回陣列。",
  "A Set keeps only unique values; spread it back into an array."),
 ("計算字串中每個字元次數", "count character frequencies", "javascript",
  "function countChars(s) {\n  const map = {};\n  for (const ch of s) map[ch] = (map[ch] || 0) + 1;\n  return map;\n}",
  "用物件當計數器，逐字元累加。",
  "Use an object as a counter and increment per character."),
 ("防抖 debounce", "implement debounce", "javascript",
  "function debounce(fn, delay) {\n  let timer;\n  return (...args) => {\n    clearTimeout(timer);\n    timer = setTimeout(() => fn(...args), delay);\n  };\n}",
  "每次呼叫都重置計時器，停下來 delay 毫秒後才真正執行，常用於搜尋輸入框。",
  "Each call resets the timer; fn runs only after input pauses for delay ms."),
 ("節流 throttle", "implement throttle", "javascript",
  "function throttle(fn, wait) {\n  let last = 0;\n  return (...args) => {\n    const now = Date.now();\n    if (now - last >= wait) { last = now; fn(...args); }\n  };\n}",
  "限制函式最多每 wait 毫秒執行一次，常用於 scroll 事件。",
  "Limits fn to at most once per wait interval; common for scroll handlers."),
 ("深拷貝物件", "deep copy an object", "javascript",
  "const copy = structuredClone(obj);",
  "structuredClone 是瀏覽器與 Node 內建的深拷貝，能處理巢狀物件、陣列、Date、Map 等。",
  "structuredClone is built into browsers and Node and handles nested objects, Date, Map, etc."),
 ("用 fetch 取得 JSON", "fetch JSON data", "javascript",
  "async function getJson(url) {\n  const res = await fetch(url);\n  if (!res.ok) throw new Error('HTTP ' + res.status);\n  return res.json();\n}",
  "先檢查 res.ok 再解析 JSON；網路或 HTTP 錯誤會拋出例外，呼叫端用 try/catch 處理。",
  "Check res.ok before parsing; handle failures with try/catch at the call site."),
 ("延遲 sleep 函式", "write a sleep function", "javascript",
  "const sleep = ms => new Promise(r => setTimeout(r, ms));\nawait sleep(1000); // 等 1 秒",
  "把 setTimeout 包成 Promise，就能用 await 等待。",
  "Wrap setTimeout in a Promise so you can await it."),
 ("格式化日期", "format a date", "javascript",
  "const fmt = new Intl.DateTimeFormat('zh-TW', {\n  year: 'numeric', month: '2-digit', day: '2-digit'\n});\nconsole.log(fmt.format(new Date()));",
  "Intl.DateTimeFormat 依語系格式化日期，不必手動拼字串。",
  "Intl.DateTimeFormat formats dates per locale without manual string building."),
 ("依屬性把陣列分組", "group an array by a property", "javascript",
  "function groupBy(arr, key) {\n  return arr.reduce((acc, item) => {\n    (acc[item[key]] ??= []).push(item);\n    return acc;\n  }, {});\n}",
  "用 reduce 累積成物件，鍵是屬性值，值是該組的陣列。",
  "reduce into an object keyed by the property, each value an array of items."),
 ("檢查回文", "check for a palindrome", "javascript",
  "function isPalindrome(s) {\n  const t = s.toLowerCase().replace(/[^a-z0-9]/g, '');\n  return t === [...t].reverse().join('');\n}",
  "先去掉非英數字元並轉小寫，再和反轉後的字串比較。",
  "Normalize the string, then compare it with its reverse."),
 ("隨機整數", "generate a random integer in a range", "javascript",
  "const randInt = (min, max) =>\n  Math.floor(Math.random() * (max - min + 1)) + min;",
  "Math.random() 產生 [0,1)，乘上範圍寬度後取整，再加上 min，含頭尾。",
  "Scale Math.random() to the range width, floor it, and add min. Inclusive both ends."),
 ("把物件轉成查詢字串", "convert an object to a query string", "javascript",
  "const qs = new URLSearchParams({ q: 'hello world', page: 2 }).toString();\n// 'q=hello+world&page=2'",
  "URLSearchParams 會自動做 URL 編碼。",
  "URLSearchParams handles URL encoding for you."),
 ("事件委派", "use event delegation", "javascript",
  "list.addEventListener('click', e => {\n  const item = e.target.closest('li');\n  if (item) console.log(item.textContent);\n});",
  "只在父元素綁一個監聽器，用 closest 找被點的項目，動態新增的元素也有效。",
  "One listener on the parent; closest finds the clicked item, even for dynamically added nodes."),
 ("localStorage 存取 JSON", "store JSON in localStorage", "javascript",
  "localStorage.setItem('user', JSON.stringify({ name: 'Ann' }));\nconst user = JSON.parse(localStorage.getItem('user') || 'null');",
  "localStorage 只能存字串，物件要先 JSON.stringify，讀取時 parse 並給預設值避免 null 出錯。",
  "localStorage stores strings only: stringify on save, parse with a fallback on load."),
 ("Promise.all 平行請求", "run requests in parallel with Promise.all", "javascript",
  "const [a, b] = await Promise.all([\n  fetch('/api/a').then(r => r.json()),\n  fetch('/api/b').then(r => r.json())\n]);",
  "Promise.all 同時等待多個 Promise，全部成功才 resolve，任一失敗就 reject。",
  "Promise.all waits for all promises; it rejects if any one fails."),
 ("柯里化 curry", "implement curry", "javascript",
  "const curry = fn => (...a) =>\n  a.length >= fn.length ? fn(...a) : (...b) => curry(fn)(...a, ...b);",
  "參數還沒集滿就回傳新函式繼續收集，集滿才執行原函式。",
  "Keep returning a function collecting arguments until enough are gathered."),
 ("二分搜尋", "binary search", "javascript",
  "function binarySearch(arr, target) {\n  let lo = 0, hi = arr.length - 1;\n  while (lo <= hi) {\n    const mid = (lo + hi) >> 1;\n    if (arr[mid] === target) return mid;\n    if (arr[mid] < target) lo = mid + 1; else hi = mid - 1;\n  }\n  return -1;\n}",
  "陣列必須先排序。每次比較中間值，範圍減半，時間 O(log n)。",
  "The array must be sorted. Each step halves the range: O(log n)."),
 ("快速排序", "quick sort", "javascript",
  "function quickSort(arr) {\n  if (arr.length <= 1) return arr;\n  const pivot = arr[arr.length - 1];\n  const left = arr.slice(0, -1).filter(x => x <= pivot);\n  const right = arr.slice(0, -1).filter(x => x > pivot);\n  return [...quickSort(left), pivot, ...quickSort(right)];\n}",
  "選一個 pivot，把較小與較大的分開遞迴排序，平均 O(n log n)。",
  "Partition around a pivot and recurse; average O(n log n)."),
 ("合併排序", "merge sort", "javascript",
  "function mergeSort(arr) {\n  if (arr.length <= 1) return arr;\n  const mid = arr.length >> 1;\n  const L = mergeSort(arr.slice(0, mid));\n  const R = mergeSort(arr.slice(mid));\n  const out = [];\n  let i = 0, j = 0;\n  while (i < L.length && j < R.length)\n    out.push(L[i] <= R[j] ? L[i++] : R[j++]);\n  return [...out, ...L.slice(i), ...R.slice(j)];\n}",
  "先切半遞迴排序，再把兩個有序陣列合併，穩定 O(n log n)。",
  "Split, sort each half, then merge. Stable O(n log n)."),
 ("檢查括號是否配對", "validate balanced parentheses", "javascript",
  "function isBalanced(s) {\n  const pairs = { ')': '(', ']': '[', '}': '{' };\n  const stack = [];\n  for (const ch of s) {\n    if ('([{'.includes(ch)) stack.push(ch);\n    else if (pairs[ch] && stack.pop() !== pairs[ch]) return false;\n  }\n  return stack.length === 0;\n}",
  "左括號推入堆疊，右括號必須和堆疊頂端配對，最後堆疊要空。",
  "Push opening brackets; each closing bracket must match the stack top."),
 ("階乘", "compute factorial", "javascript",
  "function factorial(n) {\n  let result = 1;\n  for (let i = 2; i <= n; i++) result *= i;\n  return result;\n}",
  "迭代乘上 2 到 n，避免遞迴深度問題。",
  "Multiply 2..n iteratively to avoid recursion depth issues."),
 ("最大公因數", "greatest common divisor", "javascript",
  "function gcd(a, b) {\n  return b === 0 ? a : gcd(b, a % b);\n}",
  "歐幾里得演算法：gcd(a,b) = gcd(b, a mod b)，餘數為 0 時 a 即答案。",
  "Euclid's algorithm: gcd(a,b) = gcd(b, a mod b)."),
 ("把字串轉成數字並檢查 NaN", "parse a number safely", "javascript",
  "const n = Number(input);\nif (Number.isNaN(n)) {\n  console.log('不是有效數字');\n}",
  "用 Number() 轉換，再用 Number.isNaN 檢查，不要用全域 isNaN 以免型別強制轉換誤判。",
  "Convert with Number() and check with Number.isNaN, not the global isNaN."),
 ("陣列 map/filter/reduce 差別", "map vs filter vs reduce", "javascript",
  "const nums = [1, 2, 3, 4];\nnums.map(n => n * 2);      // [2,4,6,8] 逐一轉換\nnums.filter(n => n % 2);   // [1,3] 篩選\nnums.reduce((a, n) => a + n, 0); // 10 累積成單一值",
  "map 轉換每個元素、filter 留下符合條件的、reduce 把全部累積成一個值。",
  "map transforms, filter selects, reduce accumulates into one value."),
 ("async/await 錯誤處理", "handle errors with async/await", "javascript",
  "async function load() {\n  try {\n    const data = await getJson('/api/data');\n    console.log(data);\n  } catch (err) {\n    console.error('載入失敗', err);\n  }\n}",
  "await 的 Promise 若 reject，會跳到 catch，和同步 try/catch 用法相同。",
  "A rejected awaited promise jumps to catch, just like synchronous code."),
]

PY = [
 ("把清單數字加總", "sum a list of numbers", "python",
  "def total(nums):\n    return sum(nums)\n\nprint(total([1, 2, 3]))  # 6",
  "內建 sum() 直接加總，空清單回傳 0。",
  "Built-in sum() adds everything; an empty list returns 0."),
 ("反轉字串", "reverse a string", "python",
  "def reverse_str(s):\n    return s[::-1]\n\nprint(reverse_str('hello'))  # 'olleh'",
  "切片 [::-1] 以步長 -1 取字元，得到反轉字串。",
  "Slice [::-1] walks backwards, giving the reversed string."),
 ("判斷質數", "check if a number is prime", "python",
  "def is_prime(n):\n    if n < 2:\n        return False\n    i = 2\n    while i * i <= n:\n        if n % i == 0:\n            return False\n        i += 1\n    return True",
  "只需試除到 sqrt(n)。",
  "Trial-divide only up to sqrt(n)."),
 ("費氏數列", "compute Fibonacci numbers", "python",
  "def fib(n):\n    a, b = 0, 1\n    for _ in range(n):\n        a, b = b, a + b\n    return a\n\nprint(fib(10))  # 55",
  "迭代版 O(n) 時間、O(1) 空間，不重複計算。",
  "Iterative version: O(n) time, O(1) space."),
 ("清單去重並保持順序", "deduplicate a list keeping order", "python",
  "unique = list(dict.fromkeys([1, 2, 2, 3]))\nprint(unique)  # [1, 2, 3]",
  "dict 的鍵不重複且保持插入順序，轉回 list 即去重。",
  "Dict keys are unique and ordered; converting back gives deduped list."),
 ("計算每個元素次數", "count element frequencies", "python",
  "from collections import Counter\n\ncounts = Counter('banana')\nprint(counts)  # Counter({'a': 3, 'n': 2, 'b': 1})",
  "collections.Counter 專門做計數。",
  "collections.Counter is built for counting."),
 ("讀取文字檔", "read a text file", "python",
  "with open('data.txt', encoding='utf-8') as f:\n    content = f.read()",
  "用 with 開檔，離開區塊自動關閉；記得指定 encoding 避免亂碼。",
  "Use with so the file closes automatically; specify encoding to avoid mojibake."),
 ("寫入 JSON 檔", "write JSON to a file", "python",
  "import json\n\nwith open('out.json', 'w', encoding='utf-8') as f:\n    json.dump({'name': 'Ann'}, f, ensure_ascii=False, indent=2)",
  "ensure_ascii=False 讓中文直接寫入，indent=2 方便閱讀。",
  "ensure_ascii=False keeps Chinese characters readable; indent=2 pretty-prints."),
 ("list comprehension 篩選", "filter with a list comprehension", "python",
  "nums = [1, 2, 3, 4, 5]\nevens = [n for n in nums if n % 2 == 0]\nprint(evens)  # [2, 4]",
  "清單推導式把迴圈與條件寫成一行，可讀性高。",
  "A list comprehension combines loop and condition in one readable line."),
 ("字典依值排序", "sort a dict by value", "python",
  "scores = {'Ann': 90, 'Bob': 75}\nranked = sorted(scores.items(), key=lambda kv: kv[1], reverse=True)",
  "sorted 搭配 key 指定依值排序，reverse=True 由大到小。",
  "sorted with a key function sorts by value; reverse=True for descending."),
 ("例外處理", "handle exceptions", "python",
  "try:\n    n = int(input('輸入數字: '))\nexcept ValueError:\n    print('不是有效數字')",
  "只捕捉預期的例外型別（ValueError），不要裸 except 吞掉所有錯誤。",
  "Catch the specific exception you expect, not a bare except."),
 ("類別與物件", "define a class", "python",
  "class Dog:\n    def __init__(self, name):\n        self.name = name\n\n    def bark(self):\n        return f'{self.name} 汪汪!'\n\nprint(Dog('小黑').bark())",
  "__init__ 是建構子，self 代表物件本身，屬性存在 self 上。",
  "__init__ is the constructor; self refers to the instance."),
 ("裝飾器 decorator", "write a decorator", "python",
  "def log(fn):\n    def wrapper(*args, **kwargs):\n        print('呼叫', fn.__name__)\n        return fn(*args, **kwargs)\n    return wrapper\n\n@log\ndef add(a, b):\n    return a + b",
  "裝飾器接收函式、回傳包裝後的新函式，@log 等同 add = log(add)。",
  "A decorator takes a function and returns a wrapped one; @log means add = log(add)."),
 ("產生器 generator", "write a generator", "python",
  "def countdown(n):\n    while n > 0:\n        yield n\n        n -= 1\n\nprint(list(countdown(3)))  # [3, 2, 1]",
  "yield 逐一產出值，不必先把全部結果存進清單，省記憶體。",
  "yield produces values lazily, saving memory."),
 ("二分搜尋", "binary search", "python",
  "import bisect\n\narr = [1, 3, 5, 7]\ni = bisect.bisect_left(arr, 5)\nprint(i)  # 2",
  "bisect 模組提供二分搜尋，陣列必須已排序。",
  "The bisect module does binary search on a sorted list."),
 ("快速排序", "quick sort", "python",
  "def quick_sort(arr):\n    if len(arr) <= 1:\n        return arr\n    pivot = arr[-1]\n    left = [x for x in arr[:-1] if x <= pivot]\n    right = [x for x in arr[:-1] if x > pivot]\n    return quick_sort(left) + [pivot] + quick_sort(right)",
  "以 pivot 分割大小兩邊遞迴排序，平均 O(n log n)。實務上直接用 sorted()。",
  "Partition around a pivot and recurse. In practice, just use sorted()."),
 ("檢查回文", "check for a palindrome", "python",
  "def is_palindrome(s):\n    t = ''.join(c.lower() for c in s if c.isalnum())\n    return t == t[::-1]",
  "先留下英數字元並轉小寫，再和反轉字串比較。",
  "Keep alphanumerics, lowercase, compare with the reverse."),
 ("隨機抽樣", "pick random items", "python",
  "import random\n\nprint(random.choice(['a', 'b', 'c']))\nprint(random.sample(range(100), 5))  # 不重複抽 5 個",
  "choice 抽一個，sample 不重複抽多個。",
  "choice picks one; sample picks several without repetition."),
 ("日期加減", "add days to a date", "python",
  "from datetime import date, timedelta\n\nprint(date.today() + timedelta(days=7))",
  "timedelta 表示時間差，可和 date 相加減。",
  "timedelta represents a duration you can add to a date."),
 ("正規表達式找 email", "find emails with regex", "python",
  "import re\n\ntext = '聯絡 ann@example.com 或 bob@test.org'\nprint(re.findall(r'[\\w.]+@[\\w.]+', text))",
  "re.findall 回傳所有符合的片段；簡單情境可用，嚴格驗證請用專門函式庫。",
  "re.findall returns all matches; use a dedicated validator for strict checks."),
 ("合併兩個字典", "merge two dicts", "python",
  "a = {'x': 1}\nb = {'y': 2}\nmerged = {**a, **b}  # {'x': 1, 'y': 2}",
  "展開運算子合併字典，後者同名鍵會覆蓋前者。Python 3.9+ 也可用 a | b。",
  "Dict unpacking merges; later keys win. Python 3.9+ also supports a | b."),
 ("字串格式化 f-string", "format strings with f-strings", "python",
  "name, score = 'Ann', 95\nprint(f'{name} 得到 {score} 分')\nprint(f'{3.14159:.2f}')  # 3.14",
  "f-string 在字串前加 f，大括號內放變數或運算式，可加格式規格。",
  "Prefix with f and put expressions in braces, with optional format specs."),
 ("遞迴算階乘", "factorial with recursion", "python",
  "def factorial(n):\n    return 1 if n <= 1 else n * factorial(n - 1)",
  "遞迴要有終止條件（n<=1），否則無限遞迴。深遞迴可能超過 Python 遞迴上限。",
  "Recursion needs a base case; deep recursion can hit Python's limit."),
 ("用 requests 抓網頁", "fetch a web page with requests", "python",
  "import requests\n\nres = requests.get('https://example.com', timeout=10)\nres.raise_for_status()\nprint(res.text[:100])",
  "記得設 timeout 避免無限等待，raise_for_status 讓 HTTP 錯誤拋出例外。",
  "Always set a timeout; raise_for_status turns HTTP errors into exceptions."),
 ("虛擬環境 venv", "create a virtual environment", "bash",
  "python3 -m venv .venv\nsource .venv/bin/activate\npip install requests",
  "venv 隔離專案的套件版本，避免和系統 Python 互相干擾。",
  "venv isolates project dependencies from the system Python."),
 ("檢查型別", "check types", "python",
  "x = 42\nprint(type(x))          # <class 'int'>\nprint(isinstance(x, int))  # True",
  "isinstance 會考慮繼承關係，判斷型別時比 type() == 更合適。",
  "isinstance respects inheritance and is preferred over type() ==."),
 ("把清單切成小塊", "chunk a list", "python",
  "def chunked(arr, size):\n    return [arr[i:i+size] for i in range(0, len(arr), size)]\n\nprint(chunked([1,2,3,4,5], 2))  # [[1,2],[3,4],[5]]",
  "以 size 為步長切片，得到固定大小的子清單。",
  "Slice with a step of size to get fixed-size sublists."),
 ("找兩數之和 two sum", "two sum", "python",
  "def two_sum(nums, target):\n    seen = {}\n    for i, n in enumerate(nums):\n        if target - n in seen:\n            return [seen[target - n], i]\n        seen[n] = i\n    return []",
  "用字典記住看過的數字與索引，找補數只需 O(1)，總時間 O(n)。",
  "A dict of seen values makes complement lookup O(1); total O(n)."),
 ("統計文字行數", "count lines in a file", "python",
  "with open('data.txt', encoding='utf-8') as f:\n    count = sum(1 for _ in f)\nprint(count)",
  "逐行迭代計算，不必把整個檔案讀進記憶體。",
  "Iterate line by line instead of loading the whole file."),
 ("排序清單中的字典", "sort a list of dicts", "python",
  "users = [{'name': 'Bob', 'age': 30}, {'name': 'Ann', 'age': 25}]\nusers.sort(key=lambda u: u['age'])",
  "key 指定排序依據，這裡依 age 由小到大。",
  "The key function picks the sort field, here age ascending."),
]

WEB = [
 ("置中一個 div", "center a div", "css",
  ".box {\n  display: flex;\n  justify-content: center;\n  align-items: center;\n  min-height: 100vh;\n}",
  "Flexbox 三行搞定水平與垂直置中。",
  "Flexbox centers horizontally and vertically in three lines."),
 ("響應式格線排版", "responsive grid layout", "css",
  ".grid {\n  display: grid;\n  grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));\n  gap: 16px;\n}",
  "auto-fit + minmax 讓欄數隨寬度自動調整，不必寫 media query。",
  "auto-fit with minmax adjusts column count automatically."),
 ("按鈕 hover 效果", "button hover effect", "css",
  "button {\n  background: #2563eb;\n  color: #fff;\n  border: 0;\n  padding: 10px 18px;\n  border-radius: 8px;\n  transition: background .2s;\n}\nbutton:hover { background: #1d4ed8; }",
  "transition 讓顏色變化平滑過渡。",
  "transition smooths the color change."),
 ("基本 HTML 頁面結構", "basic HTML page structure", "html",
  "<!DOCTYPE html>\n<html lang=\"zh-Hant\">\n<head>\n  <meta charset=\"utf-8\">\n  <meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\n  <title>我的網站</title>\n</head>\n<body>\n  <h1>你好</h1>\n</body>\n</html>",
  "viewport meta 讓手機正確縮放，charset 避免中文亂碼。",
  "The viewport meta enables proper mobile scaling; charset prevents mojibake."),
 ("表單輸入與標籤", "form input with label", "html",
  "<label for=\"email\">電子郵件</label>\n<input id=\"email\" type=\"email\" required placeholder=\"you@example.com\">",
  "label 的 for 對應 input 的 id，點擊標籤也能聚焦輸入框，對無障礙也友善。",
  "Matching label for and input id improves usability and accessibility."),
 ("圖片響應式", "responsive image", "css",
  "img {\n  max-width: 100%;\n  height: auto;\n  display: block;\n}",
  "max-width:100% 讓圖片不超出容器，height:auto 保持比例。",
  "max-width keeps the image inside its container; height auto preserves ratio."),
 ("固定頂部導覽列", "sticky top navbar", "css",
  ".nav {\n  position: sticky;\n  top: 0;\n  background: #fff;\n  z-index: 10;\n}",
  "position: sticky 讓導覽列捲動到頂端後固定。",
  "position: sticky pins the navbar once it reaches the top."),
 ("CSS 變數做深色模式", "dark mode with CSS variables", "css",
  ":root { --bg: #fff; --text: #111; }\n@media (prefers-color-scheme: dark) {\n  :root { --bg: #111; --text: #eee; }\n}\nbody { background: var(--bg); color: var(--text); }",
  "用 CSS 變數集中管理顏色，media query 偵測系統深色偏好。",
  "CSS variables centralize colors; the media query detects system preference."),
 ("文字溢出省略號", "ellipsis for overflowing text", "css",
  ".title {\n  white-space: nowrap;\n  overflow: hidden;\n  text-overflow: ellipsis;\n}",
  "三個屬性一起用，過長文字顯示省略號。",
  "These three properties together truncate text with an ellipsis."),
 ("Flex 左右分佈", "space items apart with flex", "css",
  ".row {\n  display: flex;\n  justify-content: space-between;\n  align-items: center;\n}",
  "space-between 把第一個與最後一個推到兩端，適合標題列。",
  "space-between pushes items to both ends; great for headers."),
]

DEBUG = [
 ("JavaScript 出現 Cannot read properties of undefined", "Cannot read properties of undefined in JavaScript",
  "這表示你對 undefined 讀取屬性，例如 `user.name` 但 user 是 undefined。修法：先檢查 `if (user) ...`，或用 optional chaining `user?.name`，並往上追 user 為什麼沒被賦值（API 還沒回來、拼字錯誤、函式沒 return）。"),
 ("Python 出現 IndentationError", "IndentationError in Python",
  "Python 用縮排決定區塊。檢查：同一區塊縮排是否一致、是否混用 Tab 與空白、冒號後下一行是否有縮排。建議編輯器設定用 4 個空白並顯示空白字元。"),
 ("Python 出現 NameError: name 'x' is not defined", "NameError in Python",
  "變數還沒定義就被使用。檢查拼字、是否在賦值前使用、或變數只定義在 if 分支裡。先給預設值（例如 x = None）再依條件賦值。"),
 ("JavaScript 的 == 和 === 差別", "== vs === in JavaScript",
  "`==` 會做型別轉換（'1' == 1 為 true），`===` 不轉換、型別也要相同。實務上一律用 `===` 與 `!==`，避免意外結果；唯一常見例外是 `x == null` 同時檢查 null 與 undefined。"),
 ("為什麼我的迴圈無限執行", "why is my loop infinite",
  "通常是終止條件永遠不成立：忘了更新計數器、條件寫反、或浮點數誤差。用 console.log 印出每圈的變數檢查，並確認迴圈內有讓條件趨向結束的敘述。"),
 ("fetch 拿到 404 但程式沒報錯", "fetch returns 404 without throwing",
  "fetch 只在網路失敗時 reject，HTTP 404/500 仍算成功回應。要自己檢查 `res.ok`，不 ok 就 throw 或顯示錯誤訊息。"),
 ("CSS 樣式沒有生效", "CSS styles not applying",
  "依序檢查：選擇器拼字、檔案有沒有正確載入、快取（強制重新整理）、權重被其他規則蓋掉（用開發者工具看被劃掉的規則）、以及屬性值是否合法。"),
 ("Git 出現 merge conflict 怎麼辦", "how to resolve a merge conflict",
  "打開衝突檔案，找 `<<<<<<<`、`=======`、`>>>>>>>` 標記，保留正確內容並刪掉標記，存檔後 `git add 檔案` 再 `git commit` 完成合併。不確定時先和隊友確認哪一版是對的。"),
 ("程式跑很慢怎麼找瓶頸", "how to find performance bottlenecks",
  "先量測再優化：用 console.time / time 模組或 profiler 找出最花時間的段落。常見原因：巢狀迴圈 O(n²)、重複查詢資料庫、迴圈內做 I/O。改演算法通常比微優化有效。"),
 ("undefined 和 null 差別", "undefined vs null",
  "undefined 表示「還沒賦值」（變數宣告未給值、函式沒 return）；null 表示「刻意設為空」。檢查兩者可用 `x == null`，只檢查其一用 `===`。"),
]

CONCEPTS = [
 ("什麼是遞迴", "what is recursion",
  "遞迴是函式呼叫自己來解決更小的同類問題，必須有終止條件。例如階乘：factorial(n) = n * factorial(n-1)，到 n<=1 停止。適合樹狀結構與分治演算法，但要注意堆疊深度。"),
 ("什麼是時間複雜度 Big O", "what is Big O notation",
  "Big O 描述輸入變大時執行時間的成長速度：O(1) 常數、O(log n) 二分搜尋、O(n) 線性掃描、O(n log n) 良好排序、O(n²) 巢狀迴圈。比較演算法時看成長趨勢，不看常數。"),
 ("堆疊 stack 和佇列 queue 差別", "stack vs queue",
  "堆疊是後進先出（LIFO），像疊盤子，用於函式呼叫、括號配對、復原功能；佇列是先進先出（FIFO），像排隊，用於任務排程、廣度優先搜尋。"),
 ("什麼是 API", "what is an API",
  "API 是程式之間溝通的介面約定：你送出請求（例如 GET /users），對方回傳資料（通常是 JSON）。就像餐廳菜單：你不用知道廚房怎麼做，照菜單點餐即可。"),
 ("同步和非同步差別", "synchronous vs asynchronous",
  "同步是依序執行、等上一件做完；非同步是先發出請求（例如抓資料）不等待，繼續做其他事，完成後再用 callback、Promise 或 async/await 處理結果，避免介面卡住。"),
 ("什麼是閉包 closure", "what is a closure",
  "閉包是函式記住它被建立時的外層變數，即使外層函式已執行完。例如計數器：function counter(){ let n=0; return () => ++n; }，每次呼叫回傳的函式，n 都會累加。"),
 ("陣列和鏈結串列差別", "array vs linked list",
  "陣列連續存放，用索引存取 O(1)，但中間插入刪除要搬移元素 O(n)；鏈結串列用節點串連，插入刪除 O(1)（已知位置時），但找第 k 個要逐一走 O(n)。"),
 ("什麼是雜湊表 hash table", "what is a hash table",
  "雜湊表用雜湊函式把鍵轉成索引，平均 O(1) 查詢與插入，JavaScript 的物件/Map、Python 的 dict 都是。碰撞時用鏈結或開放定址處理。"),
 ("深度優先和廣度優先搜尋", "DFS vs BFS",
  "DFS 沿一條路走到底再回頭，用堆疊或遞迴；BFS 一層一層擴散，用佇列，能找到無權重圖的最短路徑。兩者時間都是 O(V+E)。"),
 ("什麼是 REST API", "what is a REST API",
  "REST 用 HTTP 方法操作資源：GET 讀取、POST 新增、PUT/PATCH 更新、DELETE 刪除，URL 表示資源（/users/1），狀態碼表示結果（200 成功、404 找不到、500 伺服器錯誤）。"),
]

GIT = [
 ("初始化 Git 儲存庫", "initialize a git repository", "bash",
  "git init\ngit add .\ngit commit -m \"first commit\"",
  "init 建立儲存庫，add 把檔案加入暫存，commit 建立第一個版本。"),
 ("查看 Git 狀態與差異", "check git status and diff", "bash",
  "git status\ngit diff          # 未暫存的修改\ngit diff --staged # 已暫存的修改",
  "status 看哪些檔案改了，diff 看實際改了哪幾行。"),
 ("建立並切換分支", "create and switch a branch", "bash",
  "git switch -c feature/login\n# 做完後切回主分支\ngit switch main\ngit merge feature/login",
  "switch -c 建立並切換到新分支；完成後回 main 合併。"),
 ("復原最後一次 commit 但保留修改", "undo the last commit keeping changes", "bash",
  "git reset --soft HEAD~1",
  "--soft 只移動 HEAD，修改留在暫存區，可以重新 commit。已推送的 commit 不要這樣改。"),
 ("暫存工作進度 stash", "stash work in progress", "bash",
  "git stash\ngit stash list\ngit stash pop",
  "stash 把未完成的修改先收起來，切換分支處理急事後再 pop 回來。"),
 ("查看提交歷史", "view commit history", "bash",
  "git log --oneline --graph --all -20",
  "一行一個 commit 並畫出分支圖，快速看專案演進。"),
 ("列出檔案與切換目錄", "list files and change directory", "bash",
  "ls -la\ncd ~/projects\npwd",
  "ls -la 列出含隱藏檔的詳細資訊，cd 切換目錄，pwd 顯示目前位置。"),
 ("搜尋檔案內容 grep", "search file contents with grep", "bash",
  "grep -rn \"TODO\" src/",
  "-r 遞迴搜尋目錄，-n 顯示行號。"),
 ("找檔案 find", "find files", "bash",
  "find . -name \"*.js\" -not -path \"./node_modules/*\"",
  "依檔名尋找，排除 node_modules 避免結果太多。"),
 ("查看連接埠占用", "check which process uses a port", "bash",
  "lsof -i :3000\n# 或\nss -tlnp | grep 3000",
  "開發伺服器起不來常是 port 被占用，先找出占用程序再決定是否結束它。"),
]

def code_response(lang, code, explain, intro):
    return f"{intro}\n\n```{lang}\n{code}\n```\n\n{explain}"

for category, items in [("javascript", JS), ("python", PY), ("web", WEB)]:
    for zh, en, lang, code, ezh, een in items:
        add(f"用 {lang} 寫一個函式：{zh}", code_response(lang, code, ezh, "可以這樣寫："), category)
        add(f"請給我{zh}的 {lang} 範例", code_response(lang, code, ezh, "範例如下："), category)
        add(f"Write {lang} code to {en}.", code_response(lang, code, een, "Here is an example:"), category)
        add(f"How do I {en} in {lang}?", code_response(lang, code, een, "You can do it like this:"), category)
        add(f"解釋這段 {lang} 程式碼在做什麼：\n```{lang}\n{code}\n```",
            f"這段程式碼的用途是{zh}。{ezh}", category)
        add(f"{zh}要怎麼寫？給我程式碼就好", f"```{lang}\n{code}\n```", category)

for zh, en, answer in DEBUG:
    add(zh, answer, "debug")
    add(f"請解釋：{zh}", answer, "debug")
    add(f"遇到這個問題怎麼辦：{zh}", answer, "debug")
    add(en + "?", answer, "debug")

for zh, en, answer in CONCEPTS:
    add(zh + "？", answer, "concepts")
    add(f"用簡單的方式{zh}", answer, "concepts")
    add(en.capitalize() + "?", answer, "concepts")
    add(f"請舉例說明{zh}", answer, "concepts")

for zh, en, lang, code, explain in GIT:
    add(f"怎麼{zh}？", code_response(lang, code, explain, "指令如下："), "git-terminal")
    add(f"{zh}的指令是什麼？", f"```{lang}\n{code}\n```\n\n{explain}", "git-terminal")
    add(f"How do I {en}?", code_response(lang, code, explain, "Use these commands:"), "git-terminal")
    add(f"終端機：{zh}", f"```{lang}\n{code}\n```", "git-terminal")

# 參數化小任務：變數名/數值變化，程式碼由模板保證正確
names = ["calc", "compute", "solve", "run", "process"]
for i, name in enumerate(names):
    for a, b in [(3, 4), (5, 7), (10, 20), (6, 9)]:
        add(f"用 JavaScript 寫函式 {name}，回傳兩個數字相乘，並示範 {a} 乘 {b}",
            f"```javascript\nfunction {name}(a, b) {{\n  return a * b;\n}}\nconsole.log({name}({a}, {b})); // {a*b}\n```", "javascript")
        add(f"用 Python 寫函式 {name}，回傳兩個數字相加，並示範 {a} 加 {b}",
            f"```python\ndef {name}(a, b):\n    return a + b\n\nprint({name}({a}, {b}))  # {a+b}\n```", "python")
for n in [5, 10, 20, 50, 100]:
    add(f"用 Python 計算 1 加到 {n} 的總和",
        f"```python\ntotal = sum(range(1, {n + 1}))\nprint(total)  # {n*(n+1)//2}\n```\n\nrange(1, {n+1}) 產生 1 到 {n}，sum 直接加總。", "python")
    add(f"用 JavaScript 印出 1 到 {n} 的偶數",
        f"```javascript\nfor (let i = 2; i <= {n}; i += 2) {{\n  console.log(i);\n}}\n```", "javascript")
for word in ["hello", "solov", "coding", "python", "javascript"]:
    add(f"用 Python 把字串 '{word}' 轉成大寫並印出長度",
        f"```python\ns = '{word}'\nprint(s.upper())  # {word.upper()}\nprint(len(s))     # {len(word)}\n```", "python")
    add(f"用 JavaScript 把字串 '{word}' 重複 3 次",
        f"```javascript\nconsole.log('{word}'.repeat(3)); // {word*3}\n```", "javascript")
for nums in [[2, 4, 6], [5, 10, 15], [1, 3, 5, 7]]:
    add(f"用 Python 算清單 {nums} 的平均值",
        f"```python\nnums = {nums}\nprint(sum(nums) / len(nums))  # {sum(nums)/len(nums)}\n```", "python")
    add(f"用 JavaScript 把陣列 {nums} 每個元素平方",
        f"```javascript\nconst nums = {nums};\nconst squared = nums.map(n => n * n);\nconsole.log(squared); // {[n*n for n in nums]}\n```", "javascript")
for person in ["小明", "Ann", "Bob", "小華"]:
    add(f"用 Python 寫函式跟 {person} 打招呼",
        f"```python\ndef greet(name):\n    return f'你好，{{name}}！'\n\nprint(greet('{person}'))\n```", "python")
    add(f"用 JavaScript 寫函式跟 {person} 打招呼",
        f"```javascript\nfunction greet(name) {{\n  return `你好，${{name}}！`;\n}}\nconsole.log(greet('{person}'));\n```", "javascript")

random.shuffle(rows)
with open("dataset.jsonl", "w", encoding="utf-8") as f:
    for r in rows:
        f.write(json.dumps(r, ensure_ascii=False) + "\n")
counts = collections.Counter(r["category"] for r in rows)
print("total", len(rows))
for k, v in sorted(counts.items()):
    print(k, v)
