// The lists of the calculator in English, worded as on the real ones, for a class whose machines
// are left in English. The lists themselves are written in Vietnamese in menus.ts.
import { CONST_GROUPS, CONVERT_GROUPS } from "./tables";

const WORDS: Record<string, string> = Object.fromEntries(
  `Tính toán=Calculate|Số phức=Complex|Hệ đếm=Base-N|Ma trận=Matrix|Vectơ=Vector|Thống kê=Statistics
Phân phối=Distribution|Bảng giá trị=Table|Phương trình=Equation/Func|Bất phương trình=Inequality
Kiểm tra=Verify|Tỉ lệ=Ratio|Bảng tính=Spreadsheet|Hộp toán học=Math Box
Hàm hypebol=Hyperbolic Func|Đơn vị góc=Angle Unit|Kí hiệu kĩ thuật=Engineer Symbol
Độ (°)=Degrees (°)|Radian (r)=Radians (r)|Grad (g)=Gradians (g)|Độ=Degree|Radian=Radian|Grad=Gradian
Chọn lại dạng=Select Type|Chọn loại=Select Type|Argument=Argument|Số phức liên hợp=Conjugate
Phần thực=Real Part|Phần ảo=Imaginary Part|Đặt ma trận=Define Matrix|Sửa ma trận=Edit Matrix
Tính với ma trận=Matrix Calc|Đặt vectơ=Define Vector|Sửa vectơ=Edit Vector|Tính với vectơ=Vector Calc
Định thức=Determinant|Chuyển vị=Transposition|Ma trận đơn vị=Identity|Tích vô hướng=Dot Product
Tích có hướng=Cross Product|Góc=Angle|Vectơ đơn vị=Unit Vector|Bảng nhập=Editor|Sửa bảng=Edit
Chèn hàng=Insert Row|Xóa hết=Delete All|Số liệu=Data|Kết quả một biến=1-Variable Calc
Kết quả hai biến=2-Variable Calc|Kết quả hồi quy=Regression Calc|Tính với các số đặc trưng=Statistics Calc
Một biến=1-Variable|Hai biến=2-Variable|Nhập/Xuất=Input/Output|Dạng số=Number Format
Kết quả phân số=Fraction Result|Kết quả số phức=Complex Result|Thống kê (tần số)=Statistics (Freq)
Phương trình (nghiệm phức)=Equation/Func (Complex Roots)|Số thập phân tuần hoàn=Recurring Decimal
Dấu thập phân=Decimal Mark|Dấu tách hàng nghìn=Digit Separator|Dấu tách=Digit Separator
Ngôn ngữ=Language|Độ tương phản=Contrast|Cài đặt tính toán=Calc Settings|Cài đặt máy=System Settings
Đặt lại=Reset|Bắt đầu sử dụng=Get Started|Tự tắt máy=Auto Power Off|Mã QR=QR Code|Tiếng Việt=Tiếng Việt
Fix (số chữ số sau dấu phẩy)=Fix|Sci (số chữ số có nghĩa)=Sci|Fix: chọn 0 đến 9=Fix: Select 0~9
Sci: chọn 0 đến 9=Sci: Select 0~9|Tần số=Frequency|Nghiệm phức=Complex Roots|Tuần hoàn=Recurring Dec
Bật=On|Tắt=Off|Hỗn số=Mixed Fraction|Phân số=Improper Fraction|Chỉ f(x)=f(x)|f(x) và g(x)=f(x),g(x)
Dấu chấm=Dot|Dấu phẩy=Comma|Cài đặt=Setup Data|Bộ nhớ=Memory|Tất cả=Initialize All
Đặt lại cài đặt?=Reset Setup Data?|Xóa bộ nhớ?=Clear Memory?|Đặt lại tất cả?=Initialize All?
Có=Yes|Không=No|[=] Đồng ý=[=] Yes|[AC] Bỏ qua=[AC] Cancel|Hằng số=Sci Constants|Đổi đơn vị=Unit Conversions
Bảng nguyên tử khối=Atomic Table|Hệ phương trình=Simul Equation|Phương trình đa thức=Polynomial
SOLVE (dò nghiệm)=Solver|Hệ: số ẩn? Chọn 2 đến 4=Number of Unknowns? Select 2~4
Bậc? Chọn 2 đến 4=Degree? Select 2~4|Danh sách x=List|Một giá trị x=Variable|Số cột?=Columns?
Sửa=Edit|Đặt mới=Define New|Số hàng=Rows|Số cột=Columns|Số chiều=Dimensions|Xác nhận=Confirm
Hồi quy=Regression|Sắp xếp=Sort|x tăng dần=x Ascending|x giảm dần=x Descending|y tăng dần=y Ascending
y giảm dần=y Descending|Tần số tăng dần=Freq Ascending|Tần số giảm dần=Freq Descending
Tổng Σ=Summation|Số đặc trưng=Variable|Trung bình, phương sai=Mean/Var/Dev|Min, max=Min/Max|Min, max, tứ phân vị=Min/Max/Quartile
Phân phối chuẩn=Norm Dist|Tổng=Summation|Thập phân=Decimal|Thập lục phân=Hexadecimal|Nhị phân=Binary
Bát phân=Octal|Chuẩn=Standard|Số thập phân=Decimal|Phân tích thừa số nguyên tố=Prime Factor
Dạng a+bi=Rectangular Coord|Dạng r∠θ=Polar Coord|Dạng ×10ⁿ (ENG)=ENG Notation|Độ, phút, giây=Sexagesimal
Hàm số=Function|Đặt f(x)=Define f(x)|Đặt g(x)=Define g(x)|Đặt f(x)/g(x)=Define f(x)/g(x)
Điền công thức=Fill Formula|Điền giá trị=Fill Value|Sửa ô=Edit Cell|Bộ nhớ còn lại=Available Memory
Cắt và dán=Cut & Paste|Sao chép và dán=Copy & Paste|Tự tính lại=Auto Calc|Ô đang chọn hiện=Show Cell
Công thức=Formula|Giá trị=Value|Khoảng giá trị x=Table Range|Kiểu bảng=Table Type|Tính lại=Recalculate
Chọn loại hồi quy=Select Reg Type|Hoàn tác=Undo|Chọn lại=Select Type
Bảng tần số tương đối=Relative Freq|Bật Verify=Verify ON|Tắt Verify=Verify OFF|Dấu so sánh=Verify
Tiền tố hệ đếm=Base Prefix|Phép toán logic=Logic Operation|Chữ số hệ 16=Hex Value|Khác=Other
Phân tích hàm số=Func Analysis|Xác suất=Probability|Tính toán số=Numeric Calc
Góc, tọa độ, độ phút giây=Angle/Coord/Sexa|Hypebol, lượng giác=Hyperbolic/Trig|Hằng số khoa học=Sci Constants
Gieo xúc xắc=Dice Roll|Tung đồng xu=Coin Toss|Trục số=Number Line|Đường tròn=Circle|Mấy xúc xắc?=Dice?
Mấy đồng xu?=Coins?|Tập hợp trên trục số=Number Line|Đường tròn đơn vị=Unit Circle
Nửa đường tròn=Half Circle|Mặt đồng hồ=Clock|d (thập phân)=Decimal (d)|h (thập lục phân)=Hexadecimal (h)
b (nhị phân)=Binary (b)|o (bát phân)=Octal (o)|Lấy ô khác (Grab)=Grab|Dấu $ (giữ nguyên)=$
Dấu : (từ ô đến ô)=:|Nhỏ nhất (Min)=Min|Lớn nhất (Max)=Max|Trung bình (Mean)=Mean|Tổng (Sum)=Sum
Phép tính ma trận=Matrix Calc|Phép tính vectơ=Vector Calc|Bình phương=Squared|Lập phương=Cubed
Ma trận nghịch đảo=Inverse Matrix|Đạo hàm (d/dx)=Derivative (d/dx)|Tích phân (∫)=Integration (∫)
Tổng (Σ)=Summation (Σ)|Tích (Π)=Product (Π)|Chia có dư (÷R)=Remainder (÷R)|Logarit (logₐb)=Logarithm (logₐb)
Logarit (log)=Logarithm (log)|Logarit tự nhiên (ln)=Natural Logarithm (ln)|Giai thừa (!)=Factorial (!)
Chỉnh hợp (P)=Permutation (P)|Tổ hợp (C)=Combination (C)|Số ngẫu nhiên (Ran#)=Random Number (Ran#)
Số nguyên ngẫu nhiên (RanInt#)=Random Integer (RanInt#)|ƯCLN (GCD)=GCD|BCNN (LCM)=LCM
Giá trị tuyệt đối=Absolute Value|Phần nguyên (Int)=Integer Part (Int)|Làm tròn (Rnd)=Round Off (Rnd)
Số nguyên lớn nhất (Intg)=Largest Integer (Intg)|Đổi sang tọa độ cực (Pol)=Rect to Polar (Pol)
Đổi sang tọa độ vuông góc (Rec)=Polar to Rect (Rec)|Độ phút giây=Degs Mins Secs|Nghịch đảo=Reciprocal
Lũy thừa=Power|Dấu ngăn cách=Separator (,)|Biến nhớ=Variables|Gọi ra=Recall|Lưu kết quả vào=Store`
    .split(/[|\n]/)
    // "[=] …" begins with a sign of its own
    .map((t) => {
      const i = t.startsWith("[=]") ? t.indexOf("=", 3) : t.indexOf("=");
      return [t.slice(0, i), t.slice(i + 1)];
    }),
);
const GROUPS = [
  ...["Universal", "Electromagnetic", "Atomic&Nuclear", "Physico-Chem", "Adopted Values", "Other"],
  ...["Length", "Area", "Volume", "Mass", "Velocity", "Pressure", "Energy", "Power", "Temperature"],
];
[...CONST_GROUPS, ...CONVERT_GROUPS].forEach(([t], i) => (WORDS[t] ??= GROUPS[i]!));
const NOTES = new Set(CONST_GROUPS.flatMap(([, l]) => l.map(([k, , note]) => `${k}  ${note}`)));
/** parts of a label that carry a number or a name: "2 ẩn", "MatA: chưa có" */
const PARTS: [RegExp, string][] = [
  [/ ẩn$/, " Unknowns"],
  [/ hàng$/, " Rows"],
  [/ cột$/, " Columns"],
  [/ chiều$/, " Dimensions"],
  [/ xúc xắc$/, " Dice"],
  [/ đồng xu$/, " Coins"],
  [/: chưa có$/, ": None"],
  [/: số hàng\?$/, ": Rows?"],
  [/: số chiều\?.*$/, ": Dimensions?"],
  [/: cỡ ma trận\?$/, ": Matrix Size?"],
  [/^Số hàng:/, "Rows:"],
  [/^Số cột:/, "Columns:"],
  [/^Số chiều:/, "Dimensions:"],
  [/^Biến (\S+)$/, "$1"],
  // Chuẩn, mật độ (Normal PD)
  [/^.*\(((?:Normal|Inverse|Binomial|Poisson) \w+)\)$/, "$1"],
];
/** worded otherwise on the 880 */
const ON_880: Record<string, string> = {
  "Phương trình": "Equation",
  "Kết quả một biến": "1-Var Results",
  "Kết quả hai biến": "2-Var Results",
  "Kết quả hồi quy": "Reg Results",
  "Cài đặt": "Settings & Data",
  "Bộ nhớ": "Variable Memory",
};
/** A title or an item of a list, in English; what has no Vietnamese stays. */
export function english(t: string, model: "580" | "880" = "580"): string {
  if (t.endsWith(" ✓")) return `${english(t.slice(0, -2), model)} ✓`;
  if (model === "880" && ON_880[t]) return ON_880[t];
  if (NOTES.has(t)) return t.slice(0, t.indexOf("  "));
  return WORDS[t] ?? PARTS.reduce((v, [a, b]) => v.replace(a, b), t);
}
