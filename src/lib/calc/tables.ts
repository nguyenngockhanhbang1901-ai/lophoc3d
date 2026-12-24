// Ready numbers of the calculator: powers of ten with a letter, scientific constants (CODATA 2018 on
// the 880, 2014 on the 580), unit conversions, atomic weights.
export const UNITS: Record<string, number> = {
  m: -3,
  μ: -6,
  n: -9,
  p: -12,
  f: -15,
  k: 3,
  M: 6,
  G: 9,
  T: 12,
  P: 15,
  E: 18,
};
export const CONST_GROUPS: [string, [string, number, string][]][] = [
  [
    "Hằng số vũ trụ",
    [
      ["h", 6.62607015e-34, "hằng số Planck"],
      ["ħ", 1.054571817e-34, "h/2π"],
      ["c₀", 299792458, "tốc độ ánh sáng"],
      ["ε₀", 8.8541878128e-12, "hằng số điện"],
      ["μ₀", 1.25663706212e-6, "hằng số từ"],
      ["Z₀", 376.730313668, "trở kháng chân không"],
      ["G", 6.6743e-11, "hằng số hấp dẫn"],
      ["lP", 1.616255e-35, "độ dài Planck"],
      ["tP", 5.391247e-44, "thời gian Planck"],
    ],
  ],
  [
    "Điện từ",
    [
      ["μN", 5.0507837461e-27, "manheton hạt nhân"],
      ["μB", 9.2740100783e-24, "manheton Bohr"],
      ["e", 1.602176634e-19, "điện tích nguyên tố"],
      ["Φ₀", 2.067833848e-15, "lượng tử từ thông"],
      ["G₀", 7.748091729e-5, "lượng tử độ dẫn"],
      ["KJ", 483597.8484e9, "hằng số Josephson"],
      ["RK", 25812.80745, "hằng số von Klitzing"],
    ],
  ],
  [
    "Nguyên tử, hạt nhân",
    [
      ["mp", 1.67262192369e-27, "khối lượng proton"],
      ["mn", 1.67492749804e-27, "khối lượng neutron"],
      ["me", 9.1093837015e-31, "khối lượng electron"],
      ["mμ", 1.883531627e-28, "khối lượng muon"],
      ["a₀", 5.29177210903e-11, "bán kính Bohr"],
      ["α", 7.2973525693e-3, "hằng số cấu trúc tinh tế"],
      ["re", 2.8179403262e-15, "bán kính electron"],
      ["λC", 2.42631023867e-12, "bước sóng Compton"],
      ["γp", 2.6752218744e8, "tỉ số hồi chuyển proton"],
      ["λCp", 1.32140985539e-15, "bước sóng Compton proton"],
      ["λCn", 1.31959090581e-15, "bước sóng Compton neutron"],
      ["R∞", 10973731.56816, "hằng số Rydberg"],
      ["μp", 1.41060679736e-26, "momen từ proton"],
      ["μe", -9.2847647043e-24, "momen từ electron"],
      ["μn", -9.6623651e-27, "momen từ neutron"],
      ["μμ", -4.4904483e-26, "momen từ muon"],
      ["mτ", 3.16754e-27, "khối lượng tau"],
    ],
  ],
  [
    "Hóa lí",
    [
      ["u", 1.6605390666e-27, "đơn vị khối lượng nguyên tử"],
      ["F", 96485.33212, "hằng số Faraday"],
      ["NA", 6.02214076e23, "số Avogadro"],
      ["k", 1.380649e-23, "hằng số Boltzmann"],
      ["Vm", 0.02271095464, "thể tích mol khí lí tưởng"],
      ["R", 8.314462618, "hằng số khí"],
      ["c₁", 3.741771852e-16, "hằng số bức xạ 1"],
      ["c₂", 0.01438776877, "hằng số bức xạ 2"],
      ["σ", 5.670374419e-8, "hằng số Stefan-Boltzmann"],
    ],
  ],
  [
    "Giá trị quy ước",
    [
      ["g", 9.80665, "gia tốc rơi tự do"],
      ["atm", 101325, "áp suất khí quyển chuẩn"],
      ["RK-90", 25812.807, "von Klitzing quy ước"],
      ["KJ-90", 483597.9e9, "Josephson quy ước"],
    ],
  ],
  ["Khác", [["t", 273.15, "0 °C tính theo K"]]],
];
export const CONST: Record<string, number> = Object.fromEntries(
  CONST_GROUPS.flatMap(([, l]) => l.map(([k, v]) => [k, v])),
);
/** The 580 is older: CODATA 2014, as its manual lists them. */
export const CONST_580: Record<string, number> = {
  ...CONST,
  h: 6.62607004e-34,
  ħ: 1.0545718e-34,
  "ε₀": 8.854187817e-12,
  "μ₀": 1.2566370614e-6,
  "Z₀": 376.730313461,
  G: 6.67408e-11,
  lP: 1.616229e-35,
  tP: 5.39116e-44,
  μN: 5.050783699e-27,
  μB: 9.274009994e-24,
  e: 1.6021766208e-19,
  "Φ₀": 2.067833831e-15,
  "G₀": 7.748091731e-5,
  KJ: 483597.8525e9,
  RK: 25812.8074555,
  mp: 1.672621898e-27,
  mn: 1.674927471e-27,
  me: 9.10938356e-31,
  mμ: 1.883531594e-28,
  "a₀": 0.52917721067e-10,
  α: 7.2973525664e-3,
  re: 2.8179403227e-15,
  λC: 2.4263102367e-12,
  γp: 2.6752219e8,
  λCp: 1.32140985396e-15,
  λCn: 1.31959090481e-15,
  "R∞": 10973731.568508,
  μp: 1.4106067873e-26,
  μe: -928.476462e-26,
  μn: -0.9662365e-26,
  μμ: -4.49044826e-26,
  mτ: 3.16747e-27,
  u: 1.66053904e-27,
  F: 96485.33289,
  NA: 6.022140857e23,
  k: 1.38064852e-23,
  Vm: 22.710947e-3,
  R: 8.3144598,
  "c₁": 3.74177179e-16,
  "c₂": 1.43877736e-2,
  σ: 5.670367e-8,
};
/** a▸b, times */
const RATES: [string, [string, string, number][]][] = [
  [
    "Độ dài",
    [
      ["in", "cm", 2.54],
      ["ft", "m", 0.3048],
      ["yd", "m", 0.9144],
      ["mile", "km", 1.609344],
      ["n mile", "m", 1852],
      ["pc", "km", 3.085677581e13],
    ],
  ],
  ["Diện tích", [["acre", "m²", 4046.856422]]],
  [
    "Thể tích",
    [
      ["gal(US)", "L", 3.785411784],
      ["gal(UK)", "L", 4.54609],
    ],
  ],
  [
    "Khối lượng",
    [
      ["oz", "g", 28.349523125],
      ["lb", "kg", 0.45359237],
    ],
  ],
  ["Tốc độ", [["km/h", "m/s", 1 / 3.6]]],
  [
    "Áp suất",
    [
      ["atm", "Pa", 101325],
      ["mmHg", "Pa", 133.322387415],
      ["kgf/cm²", "Pa", 98066.5],
      ["lbf/in²", "kPa", 6.894757293],
    ],
  ],
  [
    "Năng lượng",
    [
      ["kgf·m", "J", 9.80665],
      ["J", "cal", 1 / 4.1858],
    ],
  ],
  ["Công suất", [["hp", "kW", 0.7457]]],
  ["Nhiệt độ", []],
];
export const CONVERT: Record<string, (n: number) => number> = {
  "°F▸°C": (n) => ((n - 32) * 5) / 9,
  "°C▸°F": (n) => (n * 9) / 5 + 32,
};
export const CONVERT_GROUPS: [string, string[]][] = RATES.map(([title, list]) => [
  title,
  list.length
    ? list.flatMap(([a, b, k]) => {
        CONVERT[`${a}▸${b}`] = (n) => n * k;
        CONVERT[`${b}▸${a}`] = (n) => n / k;
        return [`${a}▸${b}`, `${b}▸${a}`];
      })
    : ["°F▸°C", "°C▸°F"],
]);
const WEIGHTS =
  "H 1.008,He 4.0026,Li 6.94,Be 9.0122,B 10.81,C 12.011,N 14.007,O 15.999,F 18.998,Ne 20.18,Na 22.99,Mg 24.305,Al 26.982,Si 28.085,P 30.974,S 32.06,Cl 35.45,Ar 39.948,K 39.098,Ca 40.078,Sc 44.956,Ti 47.867,V 50.942,Cr 51.996,Mn 54.938,Fe 55.845,Co 58.933,Ni 58.693,Cu 63.546,Zn 65.38,Ga 69.723,Ge 72.63,As 74.922,Se 78.971,Br 79.904,Kr 83.798,Rb 85.468,Sr 87.62,Y 88.906,Zr 91.224,Nb 92.906,Mo 95.95,Ru 101.07,Rh 102.91,Pd 106.42,Ag 107.87,Cd 112.41,In 114.82,Sn 118.71,Sb 121.76,Te 127.6,I 126.9,Xe 131.29,Cs 132.91,Ba 137.33,La 138.91,Ce 140.12,W 183.84,Re 186.21,Os 190.23,Ir 192.22,Pt 195.08,Au 196.97,Hg 200.59,Tl 204.38,Pb 207.2,Bi 208.98,Th 232.04,U 238.03";
export const ATOMS: Record<string, number> = Object.fromEntries(
  WEIGHTS.split(",").map((t) => {
    const [k, v] = t.split(" ") as [string, string];
    return [k, Number(v)];
  }),
);
