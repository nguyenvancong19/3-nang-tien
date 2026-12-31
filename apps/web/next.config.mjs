const api = process.env.API_ORIGIN || "http://127.0.0.1:3001";
export default {
  devIndicators: false,
  experimental: { cpus: 2 },
  skipTrailingSlashRedirect: true,
  async rewrites() {
    return [
      { source: "/api/:path*", destination: api + "/api/:path*" },
      { source: "/socket.io", destination: api + "/socket.io/" },
      { source: "/socket.io/", destination: api + "/socket.io/" },
    ];
  },
};
