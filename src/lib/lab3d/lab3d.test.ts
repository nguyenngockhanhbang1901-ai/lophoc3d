import { describe, expect, it } from "vitest";
import { parseSlideContent, newSlideContent } from "@/lib/slides/model";
import { isKnownModel, LAB_MODEL, MODEL_LIBRARY, modelName } from "@/lib/slides/model-library";
import { MAX_ACTIVITIES, MAX_SLIDES_PER_ACTIVITY } from "@/lib/slides/types";
import { drawFigure, eyeOf, facing, HOME, homeOf, LIGHT, toSvg, type Shape } from "./draw";
import { figureOf, labFigureSchema, len3, netNormal, sub3, unfold, type LabFigure } from "./figure";
import { handTracker, isFist, type Hand } from "./gesture";
import { problemPrompt, PROBLEM_SYSTEM, readProblem, tryLines } from "./problem";
import { SAMPLES } from "./samples";
import { EMPTY } from "./scene";
import { kept, pick, play, tell, type Line } from "./session";
import { appendSlide, labSlide, lookToView, viewToLook } from "./slide";
import { deleteLab, isLabKey, newLabKey, parseLab, saveLab } from "./store";
import { canon, splitCommands } from "./words";

const make = (...l: string[]) => {
  const p = play(l.map((t) => ({ t })));
  const bad = p.steps.find((s) => s.error);
  if (bad) throw new Error(`${bad.t}: ${bad.say}`);
  return p.scene;
};
const figure = (...l: string[]) => figureOf(make(...l));
/** the title of the answer to the last line */
const ask = (...l: string[]) => play(l.map((t) => ({ t }))).steps.at(-1)!.say;
const S_SQUARE = "Hình chóp S.ABCD đáy hình vuông cạnh a, SA vuông góc với đáy, SA = a√2";
let count = 0;
const id = () => `id-${count++}`;

describe("lệnh mẫu trên trang", () => {
  const groups = SAMPLES.map((g) => [g.title, g.lines] as const);
  it.each(groups)("%s: gõ", (_, lines) => {
    const bad = play(lines.map((t) => ({ t }))).steps.filter((s) => s.error);
    expect(bad.map((s) => `${s.t}: ${s.say}`)).toEqual([]);
  });
  it.each(groups)("%s: nói", (_, lines) => {
    const bad = play(lines.map((t) => ({ t, s: true as const }))).steps.filter((s) => s.error);
    expect(bad.map((s) => `${s.t}: ${s.say}`)).toEqual([]);
  });
});

describe("câu nói thành lệnh", () => {
  it("nghe chữ thường, số bằng chữ, chữ cái đọc rời", () => {
    const { scene, steps } = play([
      { t: "dựng hình chóp s abcd đáy là hình vuông cạnh bốn chiều cao năm", s: true },
      { t: "lấy m là trung điểm của sb", s: true },
      { t: "n trên sd sao cho sn bằng ba phần tư sd", s: true },
      { t: "nối m với n", s: true },
    ]);
    expect(steps.filter((s) => s.error)).toEqual([]);
    expect(Object.keys(scene.points)).toEqual(expect.arrayContaining(["S", "A", "B", "M", "N"]));
    // three quarters of the way down from the top
    expect(scene.points["N"]!.p[2].n).toBeCloseTo(1.25);
  });
  it("tách nhiều lệnh trong một câu", () => {
    expect(splitCommands("Hình lập phương cạnh a. Trải hình").length).toBe(2);
    expect(splitCommands("dựng hình lập phương cạnh a rồi trải hình").length).toBe(2);
  });
  it("“a căn 3” và “2a” giữ nguyên nghĩa", () => {
    expect(canon("SA = a căn 3", false)).toContain("a√3");
    expect(ask("Hình chóp tam giác đều S.ABC cạnh đáy a, chiều cao 2a", "Thể tích")).toContain(
      "\\dfrac{a^3\\sqrt{3}}{6}",
    );
  });
  it("chọn cách nghe thành lệnh trong nhiều cách", () => {
    const got = pick([], EMPTY, ["hình chọt s", "hình nón bán kính 3 chiều cao 4"]);
    expect(got?.got.error).toBeNull();
    expect(got?.got.lines).toEqual([{ t: "hình nón bán kính 3 chiều cao 4", s: true }]);
  });
});

describe("tính đúng", () => {
  it.each([
    [[S_SQUARE, "Góc giữa SC và (ABCD)"], "45^\\circ"],
    [[S_SQUARE, "Khoảng cách từ A đến (SBC)"], "\\dfrac{a\\sqrt{6}}{3}"],
    [[S_SQUARE, "Khoảng cách giữa BD và SC"], "\\dfrac{a}{2}"],
    [[S_SQUARE, "Thể tích"], "\\dfrac{a^3\\sqrt{2}}{3}"],
    [["Tứ diện đều ABCD cạnh a", "Thể tích"], "\\dfrac{a^3\\sqrt{2}}{12}"],
    [["Tứ diện đều ABCD cạnh a", "Khoảng cách giữa AB và CD"], "\\dfrac{a\\sqrt{2}}{2}"],
    [["Hình lập phương ABCD.A'B'C'D' cạnh a", "Khoảng cách giữa AC và B'D'"], "= a"],
    [["Hình lập phương ABCD.A'B'C'D' cạnh a", "Góc giữa AC và A'B"], "60^\\circ"],
    [["Lăng trụ tam giác đều ABC.A'B'C' cạnh đáy 2, chiều cao 3", "Thể tích"], "3\\sqrt{3}"],
    [["Hình nón bán kính 3, chiều cao 4", "Diện tích xung quanh"], "15\\pi"],
    [["Hình trụ bán kính 2, chiều cao 5", "Thể tích"], "20\\pi"],
    [["Mặt cầu tâm O bán kính 3", "Thể tích"], "36\\pi"],
    [
      [
        "Hệ trục Oxyz",
        "Mặt phẳng (P): x + y - 2 = 0",
        "Đường thẳng d: x = 1 + 2t, y = -1 - t, z = 2t",
        "Góc giữa d và (P)",
      ],
      "13{,}63^\\circ",
    ],
    [
      [
        "Hệ trục Oxyz",
        "Điểm A(1;2;3)",
        "Mặt phẳng (P): 2x - y + 2z + 3 = 0",
        "Khoảng cách từ A đến (P)",
      ],
      "= 3",
    ],
  ])("%s", (lines, want) => {
    expect(ask(...lines)).toContain(want);
  });
  it("giao điểm, giao tuyến, điểm trùng", () => {
    const s = make(
      "Hình chóp S.ABCD đáy hình vuông cạnh 1, chiều cao 1",
      "Lấy M trên SC sao cho SM = 2/5 SC",
      "Lấy N trên SD sao cho SN = 3/4 SD",
      "O là giao điểm của AC và BD",
      "I là giao điểm của MN và CD",
    );
    // MN meets CD: both are in the plane (SCD); the height of I is that of the base
    expect(s.points["I"]!.p[2].n).toBeCloseTo(s.points["C"]!.p[2].n);
    const [o, a, c] = ["O", "A", "C"].map((n) => s.points[n]!.p[0].n);
    expect(o).toBeCloseTo((a! + c!) / 2);
    expect(ask(S_SQUARE, "Giao tuyến của (SAC) và (SBD)")).toContain("(SAC)");
  });
  it("nói rõ khi không làm được", () => {
    const p = play([{ t: S_SQUARE }, { t: "Giao điểm của SA và BC" }, { t: "vẽ con mèo" }]);
    expect(p.steps[1]!.error).toBe(true);
    expect(p.steps[1]!.say).toContain("chéo nhau");
    expect(p.steps[2]!.say).toContain("chưa hiểu");
    // the figure is as it was
    expect(Object.keys(p.scene.points).sort()).toEqual(["A", "B", "C", "D", "S"]);
  });
  it("đường được hỏi thì hiện trên hình", () => {
    const f = figure(S_SQUARE, "Khoảng cách giữa BD và SC");
    const p = (n: string) => f.points.find((x) => x.n === n)!.p;
    expect(
      f.segs.some(
        (s) =>
          (len3(sub3(s.a, p("B"))) < 1e-6 && len3(sub3(s.b, p("D"))) < 1e-6) ||
          (len3(sub3(s.a, p("D"))) < 1e-6 && len3(sub3(s.b, p("B"))) < 1e-6),
      ),
    ).toBe(true);
  });
  it("tô được mặt trùng với mặt đã dựng", () => {
    expect(ask(S_SQUARE, "Mặt phẳng (P) đi qua S, B, D", "Tô tam giác SBD")).toContain("Đã tô");
  });
  it("không dùng từ của chương trình cũ", () => {
    expect(ask(S_SQUARE, "M là trung điểm của SC", "Cắt khối bởi mặt phẳng (ABM)")).not.toMatch(
      /thiết diện/i,
    );
  });
});

describe("hoàn tác, chạy lại", () => {
  it("lệnh không vẽ gì giữ nguyên danh sách", () => {
    const lines: Line[] = [{ t: S_SQUARE }];
    const scene = play(lines).scene;
    const got = tell(lines, scene, "hoàn tác");
    expect(got.lines).toBe(lines);
    expect(got.effects).toEqual([{ k: "undo" }]);
  });
  it("khối mới bắt đầu hình mới", () => {
    const got = tell([{ t: S_SQUARE }], make(S_SQUARE), "Hình lập phương cạnh a");
    expect(got.fresh).toBe(true);
    expect(got.lines).toHaveLength(1);
  });
  it("sai ở lệnh thứ hai thì vẫn giữ lệnh thứ nhất", () => {
    const got = tell([], EMPTY, "Hình lập phương cạnh a. vẽ con mèo");
    expect(got.lines).toHaveLength(1);
    expect(got.error).toContain("chưa hiểu");
  });
  it("chỉ giữ lệnh làm nên hình", () => {
    const steps = play([
      { t: "Hình lập phương cạnh a" },
      { t: S_SQUARE },
      { t: "trải hình" },
      { t: "vẽ con mèo" },
      { t: "M là trung điểm của SC" },
    ]).steps;
    expect(kept(steps).map((l) => l.t)).toEqual([S_SQUARE, "M là trung điểm của SC"]);
  });
});

describe("hình vẽ", () => {
  const lines = (shapes: Shape[]) => shapes.filter((s) => s.k === "line");
  it("nét khuất nét liền của hình lập phương", () => {
    const f = figure("Hình lập phương ABCD.A'B'C'D' cạnh a");
    const all = lines(drawFigure(f, HOME, { width: 600, height: 500 }));
    // three edges meet at the hidden corner
    expect(all.filter((s) => s.dash)).toHaveLength(3);
    expect(all.filter((s) => !s.dash)).toHaveLength(9);
  });
  it("mọi hình mẫu vẽ được, nằm gọn trong khung và lưu được", () => {
    for (const t of SAMPLES[0]!.lines) {
      const f = figure(t);
      expect(labFigureSchema.safeParse(JSON.parse(JSON.stringify(f))).success).toBe(true);
      const shapes = drawFigure(f, homeOf(f), { width: 800, height: 600 });
      const all = shapes.flatMap((s) => ("pts" in s ? s.pts : "at" in s ? [s.at] : [s.c]));
      expect(all.length).toBeGreaterThan(3);
      for (const [x, y] of all) {
        expect(x, t).toBeGreaterThan(-1);
        expect(x, t).toBeLessThan(801);
        expect(y, t).toBeGreaterThan(-1);
        expect(y, t).toBeLessThan(601);
      }
      const svg = toSvg(shapes, 800, 600, LIGHT);
      expect(svg).not.toMatch(/NaN|undefined|Infinity/);
    }
  });
  it("trải phẳng: mọi mặt nằm trên một mặt phẳng, cạnh giữ nguyên độ dài", () => {
    for (const t of [
      "Hình lập phương cạnh 2",
      S_SQUARE,
      "Lăng trụ tam giác đều ABC.A'B'C' cạnh đáy 2, chiều cao 3",
      "Hình nón bán kính 3, chiều cao 4",
    ]) {
      const body = figure(t).body!;
      const n = netNormal(body);
      const flat = unfold(body, 1);
      const height = (p: readonly number[]) => p[0]! * n[0] + p[1]! * n[1] + p[2]! * n[2];
      const h = height(flat[0]![0]!);
      flat.forEach((face, i) =>
        face.forEach((p, j) => {
          expect(height(p), t).toBeCloseTo(h, 5);
          const next = (j + 1) % face.length;
          const was = body.faces[i]!;
          expect(len3(sub3(p, face[next]!))).toBeCloseTo(
            len3(sub3(body.verts[was[j]!]!, body.verts[was[next]!]!)),
            5,
          );
        }),
      );
    }
  });
  it("nhìn vuông góc với một mặt", () => {
    const e = eyeOf(facing([1, 0, 0], HOME)).e;
    expect(Math.abs(e[0])).toBeCloseTo(1);
  });
});

describe("tay trước camera", () => {
  /** 21 points: the wrist at (x, y), fingers straight up or curled */
  const hand = (x: number, y: number, fist: boolean): Hand =>
    Array.from({ length: 21 }, (_, i) => {
      if (!i) return { x, y };
      const finger = Math.floor((i - 1) / 4);
      const joint = (i - 1) % 4;
      const reach = fist ? [0.12, 0.2, 0.15, 0.1][joint]! : [0.12, 0.2, 0.26, 0.32][joint]!;
      return { x: x + (finger - 2) * 0.02, y: y - reach };
    });
  it("phân biệt nắm tay với bàn tay mở", () => {
    expect(isFist(hand(0.5, 0.6, true))).toBe(true);
    expect(isFist(hand(0.5, 0.6, false))).toBe(false);
    expect(isFist([])).toBe(false);
  });
  it("tay mở không làm hình xoay, nắm tay kéo sang phải thì mặt trước sang phải", () => {
    const open = handTracker();
    for (let i = 0; i < 8; i++) expect(open([hand(0.6 - i * 0.03, 0.6, false)]).yaw).toBe(0);
    const track = handTracker();
    let yaw = 0;
    // the camera sees a hand that goes to its owner's right move to the left
    for (let i = 0; i < 10; i++) yaw += track([hand(0.7 - i * 0.03, 0.6, true)]).yaw;
    expect(yaw).toBeLessThan(-10);
  });
  it("hai nắm tay xa nhau thì phóng to, mất tay thì thả hình", () => {
    const track = handTracker();
    let zoom = 1;
    for (let i = 0; i < 10; i++)
      zoom *= track([hand(0.4 - i * 0.02, 0.6, true), hand(0.6 + i * 0.02, 0.6, true)]).zoom;
    expect(zoom).toBeGreaterThan(1.3);
    for (let i = 0; i < 4; i++) track([]);
    expect(track([]).holding).toBe(0);
  });
});

describe("đọc đề", () => {
  it("đọc danh sách lệnh, bỏ rào ```", () => {
    expect(readProblem('```json\n{"lenh":["Tứ diện ABCD"," "],"bo_qua":["x"]}\n```')).toEqual({
      lines: ["Tứ diện ABCD"],
      left: ["x"],
    });
    expect(readProblem("xin lỗi")).toBeNull();
    expect(readProblem('{"lenh":[]}')).toBeNull();
    expect(readProblem("null")).toBeNull();
  });
  it("mọi khối nêu trong lời dặn đều dựng được", () => {
    const solids = PROBLEM_SYSTEM.split("\n").filter((l) =>
      /^(Hình (chóp|hộp|lập|nón|trụ)|Tứ diện|Lăng trụ|Mặt cầu tâm)/.test(l),
    );
    expect(solids.length).toBeGreaterThan(12);
    for (const l of solids) {
      const t = l.replace(/ \((?:hoặc|khi).*$/, "");
      expect(
        tryLines(t)
          .filter((s) => s.error)
          .map((s) => `${t}: ${s.say}`),
      ).toEqual([]);
    }
  });
  it("báo từng dòng không chạy được", () => {
    expect(tryLines("Tứ diện ABCD\nvẽ con mèo").map((s) => !!s.error)).toEqual([false, true]);
  });
  it("đề chỉ có ảnh", () => {
    expect(problemPrompt(" ", 1)).toContain("ảnh");
  });
});

describe("lưu hình", () => {
  const client = () => {
    const calls: unknown[][] = [];
    const chain: Record<string, unknown> = {
      then: (done: (v: unknown) => void) => done({ error: null, data: [] }),
    };
    for (const k of ["upsert", "delete", "eq", "select", "like", "order"])
      chain[k] = (...a: unknown[]) => {
        calls.push([k, ...a]);
        return chain;
      };
    return { calls, from: () => chain } as unknown as Parameters<typeof saveLab>[0] & {
      calls: unknown[][];
    };
  };
  it("chỉ ghi, chỉ xóa hình của trang này", async () => {
    const c = client();
    const key = newLabKey();
    expect(isLabKey(key)).toBe(true);
    await saveLab(c, "gv", { key, title: " " }, { lines: [{ t: "Tứ diện ABCD" }] });
    expect(c.calls[0]![1]).toMatchObject({ lesson_key: key, title: "Hình mới", content: { v: 1 } });
    await expect(saveLab(c, "gv", { key: "slides:x", title: "" }, { lines: [] })).rejects.toThrow();
    await expect(deleteLab(c, "gv", "slides:x")).rejects.toThrow();
    await expect(deleteLab(c, "gv", "11")).rejects.toThrow();
  });
  it("đọc lại đúng, bỏ dữ liệu lạ", () => {
    const doc = { lines: [{ t: "Tứ diện ABCD" }, { t: "nối", s: true as const }], view: HOME };
    expect(parseLab({ v: 1, ...doc })).toEqual(doc);
    expect(parseLab({ v: 2, lines: [] })).toBeNull();
    expect(parseLab(null)).toBeNull();
  });
});

describe("đưa vào bài giảng", () => {
  const f: LabFigure = figure(S_SQUARE, "M là trung điểm của SC");
  const view = { yaw: 40.1234, pitch: 12, zoom: 1.5 };
  it("thành một trang mới, đọc lại còn nguyên", () => {
    const content = newSlideContent(id);
    const next = appendSlide(content, labSlide(f, view, "Bài 3", id), id)!;
    const back = parseSlideContent(JSON.parse(JSON.stringify(next)))!;
    const slide = back.activities[0]!.slides.at(-1)!;
    expect(back.activities[0]!.slides).toHaveLength(2);
    const el = slide.elements.find((e) => e.type === "model3d")!;
    expect(el.modelId).toBe(LAB_MODEL);
    expect(el.lab).toEqual(f);
    expect(lookToView(el.view!)).toEqual({ yaw: 40.123, pitch: 12, zoom: 1.5 });
    expect(slide.elements.find((e) => e.type === "title")!.text).toBe("Bài 3");
    // the lesson before it is untouched
    expect(next.activities[0]!.slides[0]).toBe(content.activities[0]!.slides[0]);
  });
  it("bài đầy thì không thêm", () => {
    const content = newSlideContent(id);
    const slide = labSlide(f, view, "x", id);
    const full = {
      ...content.activities[0]!,
      slides: Array.from({ length: MAX_SLIDES_PER_ACTIVITY }, () => slide),
    };
    const one = appendSlide({ ...content, activities: [full] }, slide, id)!;
    expect(one.activities).toHaveLength(2);
    expect(
      appendSlide({ ...content, activities: Array(MAX_ACTIVITIES).fill(full) }, slide, id),
    ).toBeNull();
  });
  it("có tên riêng nhưng không nằm trong thư viện để chọn", () => {
    expect(modelName(LAB_MODEL)).toBe("Hình tự dựng");
    expect(isKnownModel(LAB_MODEL)).toBe(true);
    expect(MODEL_LIBRARY.some((m) => m.id === LAB_MODEL)).toBe(false);
    expect(viewToLook(view)).toEqual([40.123, 12, 1.5]);
  });
});
