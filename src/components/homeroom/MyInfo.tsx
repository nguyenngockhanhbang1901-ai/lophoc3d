// The student's own "Thông tin cá nhân": what the homeroom teacher asks for.
import { useServerFn } from "@tanstack/react-start";
import { saveMyInfo, type myInfo } from "@/lib/homeroom/care.functions";
import { displayDay } from "@/lib/homeroom/periods";
import { InfoFields } from "./InfoFields";

export type MyInfoData = NonNullable<Awaited<ReturnType<typeof myInfo>>>;

export function MyInfo({
  token,
  info,
  onSaved,
}: {
  token: string;
  info: MyInfoData;
  onSaved: (i: MyInfoData) => void;
}) {
  const save = useServerFn(saveMyInfo);
  const { form, answer, open } = info;
  return (
    <section className="site-card mx-auto grid w-full max-w-3xl gap-4 p-4 sm:p-6">
      <div>
        <h2 className="site-section-title">Thông tin cá nhân</h2>
        <p className="text-sm text-muted-foreground">
          Giáo viên chủ nhiệm cần các thông tin này. Chỉ em và thầy cô chủ nhiệm xem được.
        </p>
        {form.note && <p className="mt-2 whitespace-pre-line text-sm">{form.note}</p>}
        {open && form.until && (
          <p className="mt-1 text-sm font-medium">Hạn nhập: {displayDay(form.until)}</p>
        )}
        {!open && (
          <p className="mt-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
            Đã hết hạn nhập. Nếu cần sửa, em hãy báo thầy cô chủ nhiệm.
          </p>
        )}
      </div>
      <InfoFields
        form={form}
        answer={answer}
        disabled={!open}
        onSave={async (values, photo) => {
          const r = await save({ data: { token, values, photo } });
          onSaved({ ...info, answer: r.answer, missing: r.missing });
        }}
      />
    </section>
  );
}
