export default function Footer() {
  return (
    <footer className="border-t border-line px-4 py-8 sm:px-6">
      <div className="mx-auto flex w-full max-w-[1480px] flex-col gap-4 sm:flex-row sm:items-end sm:justify-between sm:gap-8">
        <div className="space-y-1">
          <p className="font-display text-base">HelpurWork</p>
          <p className="max-w-md text-sm text-muted">
            An AI Document Agent that designs Word documents (DOCX), PowerPoint presentations (PPTX), and
            Excel spreadsheets (XLSX) from scratch — with strict guardrails that keep it focused on documents.
          </p>
        </div>
        <p className="text-[0.76rem] leading-relaxed text-muted sm:shrink-0 sm:text-right">
          © 2026 Ayalna Inovasi Group. All rights reserved.
        </p>
      </div>
    </footer>
  );
}

