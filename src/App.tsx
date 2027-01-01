import { Box } from "@mui/material";
import CssBaseline from "@mui/material/CssBaseline";
import { Fragment, useEffect, useState } from "react";
import { BrowserRouter, useLocation, useNavigate } from "react-router-dom";
import { useConnection } from "wagmi";
import "@/index.css";

import { ErrorSplash } from "@/components/ErrorSplash";
import ContextProvider from "@/context";
import { withErrorHandler } from "@/error-handling";
import Routes from "@/routes";
import Footer from "@/sections/Footer";
import Header from "@/sections/Header";
import Sidebar from "@/sections/Sidebar";

import { ScrollToTop } from "./components/ScrollToTop/ScrollToTop";

const protectedRoutes = [
  "/deposit",
  "/topup",
  "/upgrade",
  "/consolidate",
  "/withdraw",
  "/exit",
  "/builders",
  "/pq-registration",
  "/builders/pq-registration",
];

function AppContent() {
  const { isConnected, isDisconnected } = useConnection();
  const location = useLocation();
  const navigate = useNavigate();
  const [hasConnected, setHasConnected] = useState<boolean>(false);
  const [redirectRoute, setRedirectRoute] = useState<string>("");

  useEffect(() => {
    if (isConnected && !hasConnected) {
      setHasConnected(true);
    } else if (hasConnected && isDisconnected) {
      setHasConnected(false);
      window.sessionStorage.removeItem("offline-address");
    }
  }, [isConnected, hasConnected, isDisconnected]);

  useEffect(() => {
    if (isConnected && protectedRoutes.includes(redirectRoute)) {
      setRedirectRoute("");
      navigate(redirectRoute, { replace: true });
    }
  }, [isConnected, redirectRoute, navigate]);

  useEffect(() => {
    if (location.pathname === "/") {
      navigate("/dashboard", { replace: true });
    }
  }, [location, navigate]);

  useEffect(() => {
    const isProtectedRoute = protectedRoutes.includes(location.pathname);

    if (!isConnected && isProtectedRoute) {
      setRedirectRoute(location.pathname);
      navigate("/dashboard", { replace: true });
    }
  }, [isConnected, location.pathname, navigate]);

  return (
    <Box id="root" className="flex h-dvh overflow-hidden">
      <Sidebar />
      <Box className="flex h-full grow flex-col overflow-hidden justify-between">
        <Header />
        <ScrollToTop>
          <Box className="h-full flex flex-col">
            <Box className="flex grow justify-center bg-[#171717]">
              <Box className="w-full max-w-[1400px] p-6">
                <Routes />
              </Box>
            </Box>

            <Footer />
          </Box>
        </ScrollToTop>
      </Box>
    </Box>
  );
}

function App() {
  return (
    <Fragment>
      <CssBaseline />
      <ContextProvider>
        <BrowserRouter>
          <AppContent />
        </BrowserRouter>
      </ContextProvider>
    </Fragment>
  );
}

export default withErrorHandler(App, ErrorSplash);
