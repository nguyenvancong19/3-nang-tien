import { useState, useEffect, useRef } from "react";
import { ImagePlus, Camera, X } from "lucide-react";
import { api, request } from "./data";
import { Sheet } from "./ui";

async function compress(file: File) {
  if (!file.type.startsWith("image/") || file.size > 30000000)
    throw Error("Chọn ảnh dưới 30 MB.");
  const src = URL.createObjectURL(file);
  const image = new Image();
  const canvas = document.createElement("canvas");
  try {
    image.src = src;
    await image.decode();
    const ctx = canvas.getContext("2d");
    if (!ctx) throw Error("Không thể xử lý ảnh");
    for (const limit of [1920, 1440, 1080, 800, 540]) {
      const scale = Math.min(
        1,
        limit / Math.max(image.naturalWidth, image.naturalHeight),
      );
      canvas.width = Math.max(1, Math.round(scale * image.naturalWidth));
      canvas.height = Math.max(1, Math.round(scale * image.naturalHeight));
      ctx.fillStyle = "white";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      for (const quality of [0.86, 0.7, 0.52]) {
        const blob = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob(resolve, "image/jpeg", quality),
        );
        if (blob && blob.size < 300000) return blob;
      }
    }
    throw Error("Không nén được ảnh dưới 300 KB.");
  } finally {
    canvas.width = canvas.height = 0;
    URL.revokeObjectURL(src);
  }
}

export function Photo({ id }: { id: string }) {
  const [url, set] = useState(""),
    [broken, err] = useState(false),
    [expanded, zoom] = useState(false);
  useEffect(() => {
    let active = true,
      link = "";
    request("photos/" + encodeURIComponent(id))
      .then((res) => res.blob())
      .then((blob) => {
        if (active) {
          link = URL.createObjectURL(blob);
          set(link);
        }
      })
      .catch(() => {
        if (active) err(true);
      });
    return () => {
      active = false;
      if (link) URL.revokeObjectURL(link);
    };
  }, [id]);
  if (!url)
    return <small>{broken ? "Không tải được ảnh" : "Đang tải ảnh…"}</small>;
  return (
    <>
      <button className="thumbnail" type="button" onClick={() => zoom(true)}>
        <img src={url} alt="Mở ảnh đính kèm" />
      </button>
      {expanded && (
        <Sheet title="Ảnh đính kèm" close={() => zoom(false)}>
          <img className="fullphoto" alt="Ảnh phóng to" src={url} />
        </Sheet>
      )}
    </>
  );
}
export function FilePicker({
  ids,
  change,
  limit = 12,
  busy,
  lock,
}: {
  ids: string[];
  change: (ids: string[]) => void;
  limit?: number;
  busy: boolean;
  lock: (v: boolean) => void;
}) {
  const [error, fail] = useState("");
  const gallery = useRef<HTMLInputElement>(null),
    camera = useRef<HTMLInputElement>(null);
  async function upload(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (files.length + ids.length > limit) {
      fail("Tối đa " + limit + " ảnh");
      return;
    }
    fail("");
    lock(true);
    const next = [...ids];
    try {
      for (const file of files) {
        const form = new FormData();
        form.append("file", await compress(file), "anh.jpg");
        const saved = await api<{ id: string }>("photos", form);
        next.push(saved.id);
        change([...next]);
      }
    } catch (e) {
      fail("Chưa tải được ảnh. " + (e as Error).message);
    } finally {
      lock(false);
    }
  }
  return (
    <div className="media">
      <input
        ref={gallery}
        type="file"
        aria-label="Chọn ảnh"
        hidden
        accept="image/*"
        multiple={limit > 1}
        onChange={upload}
      />
      <input
        ref={camera}
        type="file"
        aria-label="Chụp ảnh"
        hidden
        accept="image/*"
        capture="environment"
        onChange={upload}
      />
      {ids.map((id) => (
        <div key={id} className="preview">
          <Photo id={id} />
          <button
            type="button"
            aria-label="Gỡ ảnh"
            disabled={busy}
            onClick={() => change(ids.filter((i) => i !== id))}
          >
            <X />
          </button>
        </div>
      ))}
      {busy ? (
        <small role="status">Đang nén và tải ảnh…</small>
      ) : (
        ids.length < limit && (
          <>
            <button
              type="button"
              aria-label="Thư viện ảnh"
              className="soft"
              onClick={() => gallery.current?.click()}
            >
              <ImagePlus />
              {limit > 1 ? "Chọn ảnh" : ""}
            </button>
            <button
              type="button"
              aria-label="Camera"
              className="soft"
              onClick={() => camera.current?.click()}
            >
              <Camera />
              {limit > 1 ? "Chụp ảnh" : ""}
            </button>
          </>
        )
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
