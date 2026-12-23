// Ready frames for a new lesson, after the steps of a KNTT lesson plan. What to put where is said
// in each slide's notes, so nothing has to be deleted before teaching.
import { newSlide } from "./model";
import {
  SLIDE_CONTENT_VERSION,
  randomId,
  type Activity,
  type IdFactory,
  type Slide,
  type SlideContent,
} from "./types";

interface Page {
  layout: string;
  title: string;
  text?: string;
  notes: string;
}
export interface Template {
  id: string;
  name: string;
  about: string;
  parts: { title: string; pages: Page[] }[];
}
const page = (title: string, notes: string, text = "", layout = "title-content"): Page => ({
  layout,
  title,
  notes,
  ...(text ? { text } : {}),
});
const cover: Page = {
  layout: "cover",
  title: "",
  notes: "Trang bìa: tên bài đã điền sẵn. Ghi thêm lớp, số tiết ở phụ đề nếu cần.",
};

export const TEMPLATES: Template[] = [
  {
    id: "bai-moi",
    name: "Dạy bài mới",
    about: "Khởi động, Hình thành kiến thức, Luyện tập, Vận dụng, Dặn dò",
    parts: [
      {
        title: "Khởi động",
        pages: [
          cover,
          page(
            "Khởi động",
            "Một tình huống hoặc câu hỏi ngắn dẫn vào bài, 3–5 phút. Có thể dùng Gọi tên (phím R).",
          ),
        ],
      },
      {
        title: "Hình thành kiến thức",
        pages: [
          page("Mục tiêu bài học", "Hai đến ba điều học sinh làm được sau tiết này."),
          page("1. ", "Hoạt động khám phá của mục 1: để học sinh trả lời trước khi hiện kết luận."),
          page("Kiến thức cần nhớ", "Định nghĩa, định lí của mục 1. Mỗi ý một dòng để hiện dần."),
          page("Ví dụ 1", "Đề bài hiện ngay, lời giải hiện từng dòng (Chèn → Lời giải)."),
          page("2. ", "Hoạt động khám phá của mục 2."),
          page("Kiến thức cần nhớ", "Định nghĩa, định lí của mục 2."),
          page("Ví dụ 2", "Ví dụ cho mục 2."),
        ],
      },
      {
        title: "Luyện tập",
        pages: [
          page(
            "Luyện tập",
            "Lấy câu có sẵn: Chèn → Từ ngân hàng đề. Mỗi câu thành một slide, đáp án hiện khi bấm Enter.",
          ),
        ],
      },
      {
        title: "Vận dụng",
        pages: [page("Vận dụng", "Một bài toán thực tế dùng kiến thức vừa học.")],
      },
      {
        title: "Dặn dò",
        pages: [page("Dặn dò", "Bài tập về nhà, phần đọc trước cho tiết sau.")],
      },
    ],
  },
  {
    id: "luyen-tap",
    name: "Tiết luyện tập",
    about: "Nhắc lại lý thuyết, các dạng bài, kiểm tra nhanh",
    parts: [
      {
        title: "Nhắc lại",
        pages: [cover, page("Kiến thức cần nhớ", "Công thức của bài, mỗi ý một dòng.")],
      },
      {
        title: "Dạng 1",
        pages: [
          page("Dạng 1: ", "Phương pháp giải, viết theo các bước."),
          page("Bài mẫu", "Giải mẫu một bài, hiện từng dòng."),
          page("Học sinh tự làm", "Bài tương tự. Bật đếm ngược (phím T) khi học sinh làm."),
        ],
      },
      {
        title: "Dạng 2",
        pages: [
          page("Dạng 2: ", "Phương pháp giải, viết theo các bước."),
          page("Bài mẫu", "Giải mẫu một bài, hiện từng dòng."),
          page("Học sinh tự làm", "Bài tương tự."),
        ],
      },
      {
        title: "Kiểm tra nhanh",
        pages: [page("Kiểm tra nhanh", "3–5 câu trắc nghiệm lấy từ ngân hàng đề.")],
      },
    ],
  },
  {
    id: "on-chuong",
    name: "Ôn tập chương",
    about: "Sơ đồ kiến thức, câu hỏi theo từng phần, bài tổng hợp",
    parts: [
      {
        title: "Hệ thống kiến thức",
        pages: [
          cover,
          page("Kiến thức trong chương", "Sơ đồ hoặc bảng tóm tắt cả chương."),
          page("Công thức cần nhớ", "Các công thức hay dùng nhất.", "", "two-columns"),
        ],
      },
      {
        title: "Trắc nghiệm",
        pages: [page("Trắc nghiệm", "Chèn → Từ ngân hàng đề, chọn “Học sinh sai nhiều trước”.")],
      },
      {
        title: "Tự luận",
        pages: [page("Bài tổng hợp", "Bài dùng kiến thức của nhiều bài trong chương.")],
      },
    ],
  },
];

/** The frame filled with the lesson's name. */
export function fromTemplate(
  template: Template,
  lesson: string,
  id: IdFactory = randomId,
): SlideContent {
  const make = (p: Page): Slide => {
    const s = newSlide(p.layout, id);
    let title = false;
    let text = false;
    return {
      ...s,
      notes: p.notes,
      elements: s.elements.map((e) => {
        if (e.type === "title" && !title) {
          title = true;
          return { ...e, text: p.layout === "cover" ? lesson : p.title };
        }
        if (e.type === "text" && !text && p.text) {
          text = true;
          return { ...e, text: p.text };
        }
        return e;
      }),
    };
  };
  return {
    kind: "slides",
    version: SLIDE_CONTENT_VERSION,
    activities: template.parts.map((a): Activity => ({
      id: id(),
      title: a.title,
      slides: a.pages.map(make),
    })),
  };
}
