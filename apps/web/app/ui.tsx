import { X, Fish, Shrimp, Shell } from "lucide-react";
import { useRef, useEffect } from "react";
export function Sheet({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    el.scrollTop = 0;
    return () => el.close();
  }, []);
  return (
    <dialog ref={ref} onCancel={close}>
      <div className="row sticky top-0 bg-white z-10">
        <h2>{title}</h2>
        <button type="button" aria-label="Đóng" onClick={close}>
          <X />
        </button>
      </div>
      <div id="sheet-alert" />
      {children}
    </dialog>
  );
}
export function Seafood({ name }: { name: string }) {
  const Icon = /tôm/i.test(name)
    ? Shrimp
    : /cua|sò|ốc|nghêu/i.test(name)
      ? Shell
      : Fish;
  return (
    <span
      className={
        "sea " + (Icon === Fish ? "blue" : Icon === Shrimp ? "orange" : "gold")
      }
    >
      <Icon size={26} />
    </span>
  );
}
export function NumberField({
  label,
  name,
  initial,
  decimal = false,
}: {
  label: string;
  name: string;
  initial?: string;
  decimal?: boolean;
}) {
  return (
    <label>
      {label}
      <input
        type="number"
        name={name}
        required
        min={decimal ? 0.001 : 0}
        step={decimal ? 0.001 : 1}
        inputMode={decimal ? "decimal" : "numeric"}
        placeholder="0"
        defaultValue={initial}
      />
    </label>
  );
}
