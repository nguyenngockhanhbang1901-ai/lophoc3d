// Commands to try, group by group (pure). Every group works from top to bottom on its own; a test
// runs them all.
export interface SampleGroup {
  title: string;
  lines: string[];
}
export const SAMPLES: SampleGroup[] = [
  {
    title: "Dựng khối theo kích thước",
    lines: [
      "Hình chóp S.ABCD đáy hình vuông cạnh a, SA vuông góc với đáy, SA = a√3",
      "Hình chóp S.ABC đáy tam giác vuông tại B, AB = a, BC = 2a, SA vuông góc với đáy, góc giữa SC và đáy bằng 60 độ",
      "Hình chóp tứ giác đều S.ABCD cạnh đáy 4, cạnh bên 6",
      "Hình chóp cụt tứ giác đều cạnh đáy 4 và 2, chiều cao 3",
      "Tứ diện đều ABCD cạnh a",
      "Lăng trụ tam giác đều ABC.A'B'C' cạnh đáy 2, chiều cao 3",
      "Hình hộp chữ nhật kích thước 3, 4, 5",
      "Hình lập phương cạnh a",
      "Hình nón bán kính 3, chiều cao 4",
      "Hình trụ bán kính 2, chiều cao 5",
      "Mặt cầu tâm O bán kính 3",
    ],
  },
  {
    title: "Điểm, đường, giao điểm",
    lines: [
      "Hình chóp S.ABCD đáy hình vuông cạnh 4, chiều cao 5",
      "Lấy M là trung điểm của SB",
      "Lấy N trên SD sao cho SN = 3/4 SD",
      "Nối M và N",
      "G là trọng tâm của tam giác SBC",
      "Giao điểm của MN và (ABCD)",
      "Giao tuyến của (SAC) và (SBD)",
      "Hình chiếu của A lên (SBC)",
      "Mặt phẳng qua M song song với (ABCD)",
      "Cắt khối bởi mặt phẳng (AMN)",
      "Xóa mặt phẳng",
    ],
  },
  {
    title: "Tính toán",
    lines: [
      "Hình chóp S.ABCD đáy hình vuông cạnh a, SA vuông góc với đáy, SA = a√2",
      "Góc giữa SC và (ABCD)",
      "Góc giữa (SBC) và (ABCD)",
      "Góc nhị diện [S, BD, A]",
      "Khoảng cách từ A đến (SBC)",
      "Khoảng cách giữa BD và SC",
      "Thể tích",
      "Diện tích tam giác SBC",
      "Vị trí tương đối của AB và (SCD)",
    ],
  },
  {
    title: "Trải hình, xoay hình",
    lines: [
      "Hình lăng trụ tứ giác đều cạnh đáy 2, chiều cao 3",
      "Trải hình",
      "Gấp lại",
      "Xoay phải 45 độ",
      "Nhìn từ trên",
      "Nhìn từ trước",
      "Góc nhìn ban đầu",
      "Tự xoay",
      "Dừng",
      "Phóng to",
      "Thu nhỏ",
      "Ẩn tên",
      "Hiện tên",
    ],
  },
  {
    title: "Hệ trục Oxyz",
    lines: [
      "Hệ trục Oxyz",
      "Điểm A(1;2;3)",
      "Điểm B(3;0;1)",
      "Điểm C(0;1;-1)",
      "Mặt phẳng (P): x + y - 2 = 0",
      "Đường thẳng d: x = 1 + 2t, y = -1 - t, z = 2t",
      "Góc giữa d và (P)",
      "Giao điểm của d và (P)",
      "Khoảng cách từ A đến (P)",
      "Mặt phẳng (Q) đi qua A, B, C",
      "Mặt cầu (S) tâm A bán kính 2",
    ],
  },
  {
    title: "Điều khiển",
    lines: [
      "Hoàn tác",
      "Làm lại",
      "Bật camera",
      "Tắt camera",
      "Nền tối",
      "Nền trắng",
      "Lưu hình",
      "Xóa hết",
    ],
  },
];
