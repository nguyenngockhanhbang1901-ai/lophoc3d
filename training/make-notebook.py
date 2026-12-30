import json, sys
cells = []
def md(s): cells.append({"cell_type":"markdown","metadata":{},"source":s.strip("\n")})
def code(s): cells.append({"cell_type":"code","metadata":{},"execution_count":None,"outputs":[],"source":s.strip("\n")})

md(r"""
# Huấn luyện mô hình đọc chữ viết tay riêng – Lớp Học Số

Sổ này dạy một mô hình nhỏ (TrOCR) đọc chữ viết tay tiếng Việt và công thức toán, từ các dòng bạn đã duyệt trên web (mục **Tiện ích → Chấm bài tự luận → Tải dữ liệu huấn luyện**). Chạy miễn phí trên **Kaggle** (GPU T4, khoảng 30 giờ mỗi tuần) hoặc **Google Colab**.

**Trước khi chạy (trên Kaggle):**
1. Vào kaggle.com → *Datasets* → *New Dataset*, tải tệp `.zip` dữ liệu lên, chọn **Private** (riêng tư).
2. Tạo notebook mới → *File* → *Import Notebook* → chọn tệp này.
3. Bên phải: *Add Input* → chọn dataset vừa tạo; *Settings* → *Accelerator* = **GPU T4**; *Internet* = **On**.
4. Nếu muốn đưa mô hình lên Hugging Face: *Add-ons* → *Secrets* → thêm `HF_TOKEN` (token có quyền ghi, lấy ở huggingface.co → Settings → Access Tokens).
5. Bấm **Run All**. Xong thì tải tệp `mo-hinh-chu-viet-tay.zip` ở mục *Output* về máy và cất vào Google Drive.

**Trên Colab:** *Runtime* → *Change runtime type* → GPU T4, tải tệp `.zip` dữ liệu lên thư mục `/content`, rồi chạy lần lượt.
""")

code(r"""
!pip install -q "transformers>=4.44,<5" datasets evaluate jiwer "optimum[onnxruntime]>=1.21" onnx onnxruntime huggingface_hub
""")

md("## Chỉnh ở đây")
code(r"""
# Tên mô hình trên Hugging Face: "tên-tài-khoản/tên-mô-hình". Để trống nếu chưa muốn đưa lên.
HF_REPO = ""
# Mô hình xuất phát. Bản small (~60 triệu tham số) chạy nhanh trên trình duyệt.
BASE_MODEL = "microsoft/trocr-small-handwritten"
# Lần sau, để học tiếp từ mô hình riêng đã có, đổi BASE_MODEL thành HF_REPO của bạn.
EPOCHS = 20
BATCH = 16
LEARNING_RATE = 5e-5
MAX_LEN = 128
""")

md("## Đọc dữ liệu")
code(r"""
import glob, json, os, random, zipfile

# tìm labels.jsonl: dataset Kaggle đã giải nén, hoặc tệp .zip tải lên Colab
roots = glob.glob("/kaggle/input/**/labels.jsonl", recursive=True) + glob.glob("/content/**/labels.jsonl", recursive=True)
if not roots:
    zips = glob.glob("/kaggle/input/**/*.zip", recursive=True) + glob.glob("/content/*.zip")
    assert zips, "Không thấy dữ liệu: hãy thêm dataset (Kaggle) hoặc tải tệp .zip lên /content (Colab)."
    os.makedirs("/tmp/du-lieu", exist_ok=True)
    zipfile.ZipFile(zips[0]).extractall("/tmp/du-lieu")
    roots = glob.glob("/tmp/du-lieu/**/labels.jsonl", recursive=True)
LABELS = roots[0]
DATA_DIR = os.path.dirname(LABELS)
rows = [json.loads(l) for l in open(LABELS, encoding="utf-8") if l.strip()]
rows = [r for r in rows if r["text"].strip() and os.path.exists(os.path.join(DATA_DIR, r["image"]))]
random.seed(42)
random.shuffle(rows)
n_val = max(20, len(rows) // 10)
val_rows, train_rows = rows[:n_val], rows[n_val:]
print(f"{len(rows)} dòng: {len(train_rows)} để học, {len(val_rows)} để kiểm tra")
print("Có công thức:", sum(r["math"] for r in rows), "dòng")
""")

md("## Mô hình và bộ chữ\nBộ chữ của mô hình xuất phát có thể thiếu vài chữ tiếng Việt hoặc kí hiệu: những chữ còn thiếu được thêm vào.")
code(r"""
import torch
from transformers import TrOCRProcessor, VisionEncoderDecoderModel

processor = TrOCRProcessor.from_pretrained(BASE_MODEL)
model = VisionEncoderDecoderModel.from_pretrained(BASE_MODEL)
tok = processor.tokenizer

unk = tok.unk_token_id
missing = set()
for r in rows:
    for ch in set(r["text"]):
        if ch.strip() and unk in tok(ch, add_special_tokens=False).input_ids:
            missing.add(ch)
if missing:
    print("Thêm", len(missing), "chữ còn thiếu:", "".join(sorted(missing)))
    tok.add_tokens(sorted(missing))
    model.decoder.resize_token_embeddings(len(tok))

model.config.decoder_start_token_id = tok.cls_token_id if tok.cls_token_id is not None else tok.bos_token_id
model.config.pad_token_id = tok.pad_token_id
model.config.eos_token_id = tok.sep_token_id if tok.sep_token_id is not None else tok.eos_token_id
model.config.vocab_size = model.config.decoder.vocab_size = len(tok)
model.generation_config.decoder_start_token_id = model.config.decoder_start_token_id
model.generation_config.pad_token_id = model.config.pad_token_id
model.generation_config.eos_token_id = model.config.eos_token_id
model.generation_config.max_length = MAX_LEN
model.generation_config.num_beams = 4
model.generation_config.early_stopping = True
model.generation_config.no_repeat_ngram_size = 0
""")

code(r"""
from PIL import Image, ImageOps
import torchvision.transforms as T

augment = T.Compose([T.RandomRotation(2, fill=255), T.ColorJitter(0.3, 0.3)])

class Lines(torch.utils.data.Dataset):
    def __init__(self, rows, train):
        self.rows, self.train = rows, train
    def __len__(self):
        return len(self.rows)
    def __getitem__(self, i):
        r = self.rows[i]
        img = ImageOps.exif_transpose(Image.open(os.path.join(DATA_DIR, r["image"]))).convert("RGB")
        if self.train:
            img = augment(img)
        pixel_values = processor(images=img, return_tensors="pt").pixel_values[0]
        ids = tok(r["text"], max_length=MAX_LEN, truncation=True, padding="max_length").input_ids
        labels = [t if t != tok.pad_token_id else -100 for t in ids]
        return {"pixel_values": pixel_values, "labels": torch.tensor(labels)}

train_ds, val_ds = Lines(train_rows, True), Lines(val_rows, False)
""")

md("## Đo độ chính xác\nCER là tỉ lệ chữ đọc sai: càng nhỏ càng tốt. 1 − CER là phần trăm chữ đọc đúng (trên web gọi là “đọc đúng … số chữ”).")
code(r"""
import evaluate, numpy as np
cer_metric = evaluate.load("cer")

def compute_metrics(pred):
    ids = pred.predictions
    labels = np.where(pred.label_ids == -100, tok.pad_token_id, pred.label_ids)
    out = tok.batch_decode(ids, skip_special_tokens=True)
    ref = tok.batch_decode(labels, skip_special_tokens=True)
    return {"cer": cer_metric.compute(predictions=out, references=ref)}

def read_lines(rs, n=None):
    model.eval()
    out = []
    for r in rs[:n]:
        img = ImageOps.exif_transpose(Image.open(os.path.join(DATA_DIR, r["image"]))).convert("RGB")
        pv = processor(images=img, return_tensors="pt").pixel_values.to(model.device)
        with torch.no_grad():
            g = model.generate(pv)
        out.append(tok.batch_decode(g, skip_special_tokens=True)[0])
    return out

device = "cuda" if torch.cuda.is_available() else "cpu"
model.to(device)
before = read_lines(val_rows, 60)
print("Trước khi học, đọc đúng", round((1 - cer_metric.compute(predictions=before, references=[r["text"] for r in val_rows[:60]])) * 100, 1), "% số chữ")
""")

md("## Học")
code(r"""
from transformers import Seq2SeqTrainer, Seq2SeqTrainingArguments, EarlyStoppingCallback, default_data_collator

args = Seq2SeqTrainingArguments(
    output_dir="/tmp/hoc",
    per_device_train_batch_size=BATCH,
    per_device_eval_batch_size=BATCH,
    learning_rate=LEARNING_RATE,
    num_train_epochs=EPOCHS,
    warmup_ratio=0.05,
    weight_decay=0.01,
    fp16=torch.cuda.is_available(),
    eval_strategy="epoch",
    save_strategy="epoch",
    save_total_limit=2,
    load_best_model_at_end=True,
    metric_for_best_model="cer",
    greater_is_better=False,
    predict_with_generate=True,
    generation_max_length=MAX_LEN,
    logging_steps=20,
    report_to="none",
    dataloader_num_workers=2,
)
trainer = Seq2SeqTrainer(
    model=model, args=args, train_dataset=train_ds, eval_dataset=val_ds,
    data_collator=default_data_collator, compute_metrics=compute_metrics,
    callbacks=[EarlyStoppingCallback(early_stopping_patience=4)],
)
trainer.train()
""")

code(r"""
after = read_lines(val_rows)
truth = [r["text"] for r in val_rows]
score = 1 - cer_metric.compute(predictions=after, references=truth)
print(f"Sau khi học, đọc đúng {score*100:.1f}% số chữ trên {len(val_rows)} dòng kiểm tra")
for a, t in list(zip(after, truth))[:15]:
    print("Đúng:", t, "\n Đọc:", a, "\n")
""")

md("## Lưu mô hình\nBản đầy đủ (để học tiếp) và bản ONNX cho trình duyệt, tất cả gói trong `mo-hinh-chu-viet-tay.zip`.")
code(r"""
import shutil, subprocess
OUT = "/kaggle/working" if os.path.isdir("/kaggle/working") else "/content"
FULL = f"{OUT}/mo-hinh-day-du"
WEB = f"{OUT}/mo-hinh-web"
model.save_pretrained(FULL)
processor.save_pretrained(FULL)

# bản cho trình duyệt (transformers.js): onnx/encoder_model.onnx, onnx/decoder_model_merged.onnx
shutil.rmtree("/tmp/onnx", ignore_errors=True)
subprocess.run(["optimum-cli", "export", "onnx", "--model", FULL, "--task", "image-to-text-with-past", "/tmp/onnx"], check=True)
os.makedirs(f"{WEB}/onnx", exist_ok=True)
for f in os.listdir("/tmp/onnx"):
    src = f"/tmp/onnx/{f}"
    if f.endswith(".onnx") or f.endswith(".onnx_data"):
        shutil.copy(src, f"{WEB}/onnx/{f}")
    elif os.path.isfile(src):
        shutil.copy(src, f"{WEB}/{f}")

# bản nén nhẹ (q8) cho máy không có card đồ họa
from onnxruntime.quantization import quantize_dynamic, QuantType
for name in ["encoder_model", "decoder_model_merged"]:
    p = f"{WEB}/onnx/{name}.onnx"
    if os.path.exists(p):
        quantize_dynamic(p, f"{WEB}/onnx/{name}_quantized.onnx", weight_type=QuantType.QUInt8)
print(sorted(os.listdir(f"{WEB}/onnx")))

with open(f"{WEB}/README.md", "w", encoding="utf-8") as f:
    f.write(f"# Mô hình đọc chữ viết tay riêng – Lớp Học Số\n\nHọc từ {len(train_rows)} dòng, đọc đúng {score*100:.1f}% số chữ trên {len(val_rows)} dòng kiểm tra.\nDùng trên web: Tiện ích → Chấm bài tự luận → Mô hình đọc chữ riêng.\n")
shutil.rmtree("/tmp/goi", ignore_errors=True)
os.makedirs("/tmp/goi")
shutil.copytree(FULL, "/tmp/goi/mo-hinh-day-du")
shutil.copytree(WEB, "/tmp/goi/mo-hinh-web")
shutil.make_archive(f"{OUT}/mo-hinh-chu-viet-tay", "zip", root_dir="/tmp/goi")
print("Đã lưu:", f"{OUT}/mo-hinh-chu-viet-tay.zip")
""")

md("## Đưa lên Hugging Face\nWeb tải mô hình từ đây. Mô hình để **công khai** thì trình duyệt mới tải được mà không cần mật khẩu; dữ liệu ảnh của học sinh không nằm trong đó và vẫn riêng tư trên Kaggle.")
code(r"""
if HF_REPO:
    from huggingface_hub import HfApi, login
    try:
        from kaggle_secrets import UserSecretsClient
        token = UserSecretsClient().get_secret("HF_TOKEN")
    except Exception:
        token = os.environ.get("HF_TOKEN")
    if not token:
        from getpass import getpass
        token = getpass("Dán HF_TOKEN (quyền ghi): ")
    login(token=token)
    api = HfApi()
    api.create_repo(HF_REPO, exist_ok=True, private=False)
    api.upload_folder(folder_path=WEB, repo_id=HF_REPO, commit_message=f"Đọc đúng {score*100:.1f}% số chữ")
    print("Xong. Trên web, nhập địa chỉ mô hình:", HF_REPO)
else:
    print("Chưa đặt HF_REPO: tải mo-hinh-chu-viet-tay.zip ở mục Output về máy là đủ.")
""")

nb = {"cells": cells, "metadata": {"kernelspec": {"display_name": "Python 3", "language": "python", "name": "python3"}, "language_info": {"name": "python"}, "accelerator": "GPU"}, "nbformat": 4, "nbformat_minor": 5}
json.dump(nb, open(sys.argv[1], "w", encoding="utf-8"), ensure_ascii=False, indent=1)
