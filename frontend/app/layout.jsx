import "./globals.css";
import "./workspace.css";
import { Navbar } from "../components/UI";

export const metadata = {
  title: "DeepGlobe AI",
  description: "Satellite land-cover segmentation",
};

export default function Layout({ children }) {
  return (
    <html lang="en">
      <body>
        <Navbar />
        <main>{children}</main>
        <footer>DeepGlobe AI</footer>
      </body>
    </html>
  );
}
