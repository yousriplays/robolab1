import { Suspense, lazy, useEffect } from "react";
import { ThemeProvider } from "next-themes";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { initializeWebSocket } from "@/services/websocketClient";

const Index = lazy(() => import("./pages/Index"));
const Brackets = lazy(() => import("./pages/Brackets"));
const Teams = lazy(() => import("./pages/Teams"));
const Robots = lazy(() => import("./pages/Robots"));
const TeamDetail = lazy(() => import("./pages/TeamDetail"));
const NotFound = lazy(() => import("./pages/NotFound"));

const queryClient = new QueryClient();

const App = () => {
  useEffect(() => {
    // Initialize WebSocket connection on app start
    initializeWebSocket();
  }, []);

  return (
    <ThemeProvider attribute="class" defaultTheme="dark" enableSystem>
      <QueryClientProvider client={queryClient}>
        <TooltipProvider>
          <Toaster />
          <Sonner />
          <BrowserRouter>
            <Suspense fallback={<div className="p-8 text-center">Loading…</div>}>
              <Routes>
                <Route path="/" element={<Index />} />
                <Route path="/brackets" element={<Brackets />} />
                <Route path="/teams" element={<Teams />} />
                <Route path="/robots" element={<Robots />} />
                <Route path="/teams/:id" element={<TeamDetail />} />
                <Route path="*" element={<NotFound />} />
              </Routes>
            </Suspense>
          </BrowserRouter>
        </TooltipProvider>
      </QueryClientProvider>
    </ThemeProvider>
  );
};

export default App;
