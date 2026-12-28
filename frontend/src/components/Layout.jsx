import { Outlet, useLocation } from "react-router-dom";
import { AnnouncementBar } from "./AnnouncementBar.jsx";
import { Navbar } from "./Navbar.jsx";
import { Footer } from "./Footer.jsx";
import { ChatbotWidget } from "./chatbot/ChatbotWidget.jsx";

const HIDE_CHATBOT_PATHS = new Set(["/login", "/signup", "/admin"]);

export function Layout() {
  const { pathname } = useLocation();
  const normalized = pathname.replace(/\/+$/, "") || "/";
  const showChatbot = !HIDE_CHATBOT_PATHS.has(normalized);
  const isAuthPage = normalized === "/login" || normalized === "/signup";

  return (
    <div className="flex min-h-screen flex-col">
      {!isAuthPage && <AnnouncementBar />}
      <Navbar />
      <main className="mx-auto w-full max-w-[1288px] flex-1 px-4 pb-24 pt-6 sm:px-6 sm:pb-20 sm:pt-8">
        <Outlet />
      </main>
      <Footer />
      {showChatbot && <ChatbotWidget />}
    </div>
  );
}
