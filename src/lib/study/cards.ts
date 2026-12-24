// "Thẻ ghi nhớ công thức": Toán 11, Kết nối tri thức. Text with TeX between $…$. A card's id is
// kept in students' progress: never reuse or change one.
export interface Card {
  id: string;
  chapter: number;
  front: string;
  back: string;
}
export const CHAPTERS: Record<number, string> = {
  1: "Chương I. Lượng giác",
  2: "Chương II. Dãy số, cấp số",
  3: "Chương III. Mẫu số liệu ghép nhóm",
  4: "Chương IV. Quan hệ song song",
  5: "Chương V. Giới hạn, hàm số liên tục",
  6: "Chương VI. Mũ và lôgarit",
  7: "Chương VII. Quan hệ vuông góc",
  8: "Chương VIII. Xác suất",
  9: "Chương IX. Đạo hàm",
};
const c = (id: string, front: string, back: string): Card => ({
  id,
  chapter: Number(id.split("-")[0]),
  front,
  back,
});
export const CARDS: Card[] = [
  c("1-1", "$\\sin^2 x+\\cos^2 x=\\,?$", "$1$"),
  c("1-2", "$1+\\tan^2 x=\\,?$", "$\\dfrac{1}{\\cos^2 x}$ (với $\\cos x\\ne 0$)"),
  c("1-3", "$\\sin(a+b)=\\,?$", "$\\sin a\\cos b+\\cos a\\sin b$"),
  c("1-4", "$\\cos(a+b)=\\,?$", "$\\cos a\\cos b-\\sin a\\sin b$"),
  c("1-5", "$\\tan(a+b)=\\,?$", "$\\dfrac{\\tan a+\\tan b}{1-\\tan a\\tan b}$"),
  c("1-6", "$\\sin 2a=\\,?$", "$2\\sin a\\cos a$"),
  c("1-7", "$\\cos 2a=\\,?$ (ba cách viết)", "$\\cos^2a-\\sin^2a=2\\cos^2a-1=1-2\\sin^2a$"),
  c(
    "1-8",
    "Hạ bậc: $\\cos^2 a=\\,?$ và $\\sin^2 a=\\,?$",
    "$\\cos^2a=\\dfrac{1+\\cos2a}{2}$; $\\sin^2a=\\dfrac{1-\\cos2a}{2}$",
  ),
  c("1-9", "$\\cos a\\cos b=\\,?$", "$\\dfrac12\\left[\\cos(a-b)+\\cos(a+b)\\right]$"),
  c("1-10", "$\\sin a\\cos b=\\,?$", "$\\dfrac12\\left[\\sin(a-b)+\\sin(a+b)\\right]$"),
  c("1-11", "$\\sin u+\\sin v=\\,?$", "$2\\sin\\dfrac{u+v}{2}\\cos\\dfrac{u-v}{2}$"),
  c("1-12", "$\\cos u-\\cos v=\\,?$", "$-2\\sin\\dfrac{u+v}{2}\\sin\\dfrac{u-v}{2}$"),
  c(
    "1-13",
    "$\\sin x=\\sin\\alpha\\Leftrightarrow\\,?$",
    "$x=\\alpha+k2\\pi$ hoặc $x=\\pi-\\alpha+k2\\pi$ $(k\\in\\mathbb Z)$",
  ),
  c(
    "1-14",
    "$\\cos x=\\cos\\alpha\\Leftrightarrow\\,?$",
    "$x=\\pm\\alpha+k2\\pi$ $(k\\in\\mathbb Z)$",
  ),
  c("1-15", "$\\tan x=\\tan\\alpha\\Leftrightarrow\\,?$", "$x=\\alpha+k\\pi$ $(k\\in\\mathbb Z)$"),
  c(
    "1-16",
    "Chu kì tuần hoàn của $y=\\sin x$, $y=\\cos x$ và của $y=\\tan x$, $y=\\cot x$?",
    "$\\sin,\\cos$: $2\\pi$; $\\tan,\\cot$: $\\pi$",
  ),
  c(
    "1-17",
    "Trong bốn hàm số lượng giác, hàm nào chẵn, hàm nào lẻ?",
    "$y=\\cos x$ chẵn; $y=\\sin x$, $y=\\tan x$, $y=\\cot x$ lẻ",
  ),
  c("2-1", "Cấp số cộng: số hạng tổng quát $u_n=\\,?$", "$u_1+(n-1)d$"),
  c(
    "2-2",
    "Cấp số cộng: tổng $S_n=\\,?$",
    "$\\dfrac n2\\left(u_1+u_n\\right)=\\dfrac n2\\left[2u_1+(n-1)d\\right]$",
  ),
  c("2-3", "Ba số $a,b,c$ theo thứ tự lập thành cấp số cộng khi nào?", "$a+c=2b$"),
  c("2-4", "Cấp số nhân: số hạng tổng quát $u_n=\\,?$", "$u_1\\cdot q^{\\,n-1}$"),
  c("2-5", "Cấp số nhân ($q\\ne1$): tổng $S_n=\\,?$", "$\\dfrac{u_1\\left(1-q^n\\right)}{1-q}$"),
  c("2-6", "Cấp số nhân: liên hệ giữa $u_{k-1},u_k,u_{k+1}$?", "$u_k^2=u_{k-1}\\cdot u_{k+1}$"),
  c("2-7", "Dãy $(u_n)$ là dãy số tăng khi nào?", "$u_{n+1}>u_n$ với mọi $n\\in\\mathbb N^*$"),
  c(
    "3-1",
    "Mẫu ghép nhóm: số trung bình $\\overline x=\\,?$",
    "$\\dfrac{m_1x_1+\\dots+m_kx_k}{n}$, với $x_i$ là giá trị đại diện (trung điểm) của nhóm $i$",
  ),
  c(
    "3-2",
    "Mẫu ghép nhóm: trung vị $M_e=\\,?$ (nhóm chứa trung vị là $[a_p;a_{p+1})$)",
    "$a_p+\\dfrac{\\frac n2-(m_1+\\dots+m_{p-1})}{m_p}\\cdot(a_{p+1}-a_p)$",
  ),
  c(
    "3-3",
    "Mẫu ghép nhóm: mốt $M_o=\\,?$ (nhóm chứa mốt là $[a_j;a_{j+1})$)",
    "$a_j+\\dfrac{m_j-m_{j-1}}{(m_j-m_{j-1})+(m_j-m_{j+1})}\\cdot h$, với $h$ là độ dài nhóm",
  ),
  c(
    "4-1",
    "Một mặt phẳng được xác định bởi những cách nào?",
    "Ba điểm không thẳng hàng; một đường thẳng và một điểm nằm ngoài nó; hai đường thẳng cắt nhau; hai đường thẳng song song",
  ),
  c(
    "4-2",
    "Điều kiện để đường thẳng $a$ song song với $(P)$?",
    "$a\\not\\subset(P)$ và $a$ song song với một đường thẳng nằm trong $(P)$",
  ),
  c("4-3", "$a\\parallel(P)$, $a\\subset(Q)$, $(P)\\cap(Q)=b$. Kết luận gì?", "$b\\parallel a$"),
  c(
    "4-4",
    "Điều kiện để hai mặt phẳng song song?",
    "$(P)$ chứa hai đường thẳng cắt nhau cùng song song với $(Q)$",
  ),
  c(
    "4-5",
    "$(P)\\parallel(Q)$, $(R)$ cắt $(P)$ theo $a$ và cắt $(Q)$ theo $b$. Kết luận gì?",
    "$a\\parallel b$",
  ),
  c(
    "4-6",
    "Định lí Thalès trong không gian?",
    "Ba mặt phẳng đôi một song song chắn trên hai cát tuyến bất kì các đoạn thẳng tương ứng tỉ lệ",
  ),
  c(
    "4-7",
    "Phép chiếu song song giữ nguyên những gì?",
    "Tính thẳng hàng và thứ tự ba điểm; tính song song (hoặc trùng nhau); tỉ số hai đoạn thẳng cùng nằm trên một đường thẳng hoặc trên hai đường thẳng song song",
  ),
  c("5-1", "$\\lim\\dfrac{1}{n^k}=\\,?$ ($k$ nguyên dương)", "$0$"),
  c("5-2", "$\\lim q^n=\\,?$ khi $|q|<1$ và khi $q>1$", "$|q|<1$: $0$; $q>1$: $+\\infty$"),
  c("5-3", "Tổng cấp số nhân lùi vô hạn $S=\\,?$", "$\\dfrac{u_1}{1-q}$ với $|q|<1$"),
  c(
    "5-4",
    "$\\lim\\limits_{x\\to x_0}f(x)=L$ khi nào, xét theo giới hạn một bên?",
    "$\\lim\\limits_{x\\to x_0^+}f(x)=\\lim\\limits_{x\\to x_0^-}f(x)=L$",
  ),
  c("5-5", "$f$ liên tục tại $x_0$ khi nào?", "$\\lim\\limits_{x\\to x_0}f(x)=f(x_0)$"),
  c(
    "5-6",
    "$f$ liên tục trên $[a;b]$ và $f(a)\\cdot f(b)<0$. Kết luận gì?",
    "Phương trình $f(x)=0$ có ít nhất một nghiệm trong $(a;b)$",
  ),
  c("5-7", "$\\lim\\limits_{x\\to+\\infty}\\dfrac{ax+b}{cx+d}=\\,?$ ($c\\ne0$)", "$\\dfrac ac$"),
  c(
    "6-1",
    "$a^m\\cdot a^n$, $\\dfrac{a^m}{a^n}$, $\\left(a^m\\right)^n$ bằng gì?",
    "$a^{m+n}$; $a^{m-n}$; $a^{mn}$",
  ),
  c("6-2", "$a^{\\frac mn}=\\,?$ $(a>0)$", "$\\sqrt[n]{a^m}$"),
  c("6-3", "$\\log_a b=\\alpha\\Leftrightarrow\\,?$", "$a^\\alpha=b$ $(a>0,\\ a\\ne1,\\ b>0)$"),
  c(
    "6-4",
    "$\\log_a(MN)$ và $\\log_a\\dfrac MN$ bằng gì?",
    "$\\log_aM+\\log_aN$; $\\log_aM-\\log_aN$",
  ),
  c("6-5", "$\\log_a M^\\alpha=\\,?$", "$\\alpha\\log_aM$"),
  c("6-6", "Đổi cơ số: $\\log_a M=\\,?$ theo cơ số $b$", "$\\dfrac{\\log_bM}{\\log_ba}$"),
  c(
    "6-7",
    "Hàm số $y=a^x$ và $y=\\log_ax$ đồng biến khi nào, nghịch biến khi nào?",
    "$a>1$: đồng biến; $0<a<1$: nghịch biến",
  ),
  c("6-8", "Tập xác định của $y=\\log_a u(x)$?", "$u(x)>0$"),
  c(
    "6-9",
    "$\\log_ax>b\\Leftrightarrow\\,?$ (xét $a>1$ và $0<a<1$)",
    "$a>1$: $x>a^b$; $0<a<1$: $0<x<a^b$",
  ),
  c(
    "7-1",
    "Điều kiện để đường thẳng $d$ vuông góc với $(P)$?",
    "$d$ vuông góc với hai đường thẳng cắt nhau nằm trong $(P)$",
  ),
  c(
    "7-2",
    "Định lí ba đường vuông góc?",
    "$a\\not\\perp(P)$, $b\\subset(P)$, $a'$ là hình chiếu của $a$ trên $(P)$. Khi đó $b\\perp a\\Leftrightarrow b\\perp a'$",
  ),
  c(
    "7-3",
    "Góc giữa đường thẳng $a$ và $(P)$ là góc nào?",
    "Góc giữa $a$ và hình chiếu $a'$ của nó trên $(P)$; nếu $a\\perp(P)$ thì bằng $90^\\circ$",
  ),
  c(
    "7-4",
    "Điều kiện để hai mặt phẳng vuông góc?",
    "Mặt phẳng này chứa một đường thẳng vuông góc với mặt phẳng kia",
  ),
  c(
    "7-5",
    "$(P)$ và $(Q)$ cùng vuông góc với $(R)$, $(P)\\cap(Q)=d$. Kết luận gì?",
    "$d\\perp(R)$",
  ),
  c(
    "7-6",
    "Thể tích khối chóp và khối lăng trụ?",
    "$V_{\\text{chóp}}=\\dfrac13Sh$; $V_{\\text{lăng trụ}}=Sh$",
  ),
  c("7-7", "Thể tích khối chóp cụt đều?", "$V=\\dfrac13h\\left(S+S'+\\sqrt{SS'}\\right)$"),
  c("8-1", "$A$, $B$ xung khắc: $P(A\\cup B)=\\,?$", "$P(A)+P(B)$"),
  c("8-2", "Công thức cộng xác suất: $P(A\\cup B)=\\,?$", "$P(A)+P(B)-P(AB)$"),
  c("8-3", "$A$, $B$ độc lập: $P(AB)=\\,?$", "$P(A)\\cdot P(B)$"),
  c("8-4", "Biến cố đối: $P\\left(\\overline A\\right)=\\,?$", "$1-P(A)$"),
  c(
    "9-1",
    "Đạo hàm tại điểm: $f'(x_0)=\\,?$",
    "$\\lim\\limits_{x\\to x_0}\\dfrac{f(x)-f(x_0)}{x-x_0}$",
  ),
  c("9-2", "Phương trình tiếp tuyến tại $M(x_0;y_0)$?", "$y=f'(x_0)(x-x_0)+y_0$"),
  c(
    "9-3",
    "$\\left(x^n\\right)'=\\,?$ và $\\left(\\sqrt x\\right)'=\\,?$",
    "$nx^{n-1}$; $\\dfrac{1}{2\\sqrt x}$ $(x>0)$",
  ),
  c("9-4", "$\\left(\\dfrac1x\\right)'=\\,?$", "$-\\dfrac{1}{x^2}$ $(x\\ne0)$"),
  c(
    "9-5",
    "$(uv)'=\\,?$ và $\\left(\\dfrac uv\\right)'=\\,?$",
    "$u'v+uv'$; $\\dfrac{u'v-uv'}{v^2}$",
  ),
  c("9-6", "Đạo hàm hàm hợp: $y=f(u)$, $u=g(x)$ thì $y'_x=\\,?$", "$y'_u\\cdot u'_x$"),
  c("9-7", "$(\\sin x)'$, $(\\cos x)'$ bằng gì?", "$\\cos x$; $-\\sin x$"),
  c(
    "9-8",
    "$(\\tan x)'$, $(\\cot x)'$ bằng gì?",
    "$\\dfrac{1}{\\cos^2x}$; $-\\dfrac{1}{\\sin^2x}$",
  ),
  c("9-9", "$\\left(e^x\\right)'$, $\\left(a^x\\right)'$ bằng gì?", "$e^x$; $a^x\\ln a$"),
  c(
    "9-10",
    "$(\\ln x)'$, $\\left(\\log_ax\\right)'$ bằng gì? $(x>0)$",
    "$\\dfrac1x$; $\\dfrac{1}{x\\ln a}$",
  ),
];
