import "./style.css";
export const metadata = {
  title: "Ba Nàng Tiên",
  manifest: "/manifest.json",
  appleWebApp: { capable: true, statusBarStyle: "default" },
  icons: { apple: "/180.png", icon: "/192.png" },
};
export const viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#006760",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="vi">
      <body>{children}</body>
    </html>
  );
}
