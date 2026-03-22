import { QuickTradeCardApp } from "@/components/quick-trade-card/quick-trade-card-app";

export default function Home() {
  return (
    <main className="relative min-h-screen overflow-hidden">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_12%_12%,rgba(245,158,11,0.16),transparent_28%),radial-gradient(circle_at_88%_16%,rgba(245,158,11,0.08),transparent_18%),linear-gradient(180deg,rgba(255,255,255,0.02),transparent_18%)]" />
      <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_right,rgba(255,255,255,0.035)_1px,transparent_1px),linear-gradient(to_bottom,rgba(255,255,255,0.035)_1px,transparent_1px)] bg-[size:72px_72px] opacity-[0.08]" />
      <div className="relative mx-auto flex min-h-screen w-full max-w-[1560px] flex-col px-4 py-4 sm:px-6 sm:py-6 xl:px-8 xl:py-8">
        <QuickTradeCardApp />
      </div>
    </main>
  );
}
