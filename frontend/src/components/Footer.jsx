import { Github, Linkedin, Mail } from "lucide-react";

export function Footer() {
  return (
    <footer className="mt-auto border-t border-[var(--border)] bg-[var(--bg)] px-6 py-7 text-center text-xs text-[var(--text-muted)]">
      <p>Built by Ansh Kumar Vishwakarma</p>
      <div className="mt-3 flex items-center justify-center gap-5">
        <a
          href="https://github.com/itisansh"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 hover:text-[var(--text)] hover:underline"
        >
          <Github className="h-3.5 w-3.5" aria-hidden="true" />
          GitHub
        </a>
        <a
          href="https://www.linkedin.com/in/ansh-kumar-vishwakarma-326987328/"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 hover:text-[var(--text)] hover:underline"
        >
          <Linkedin className="h-3.5 w-3.5" aria-hidden="true" />
          LinkedIn
        </a>
        <a
          href="mailto:itsokayansh@gmail.com"
          className="inline-flex items-center gap-1.5 hover:text-[var(--text)] hover:underline"
        >
          <Mail className="h-3.5 w-3.5" aria-hidden="true" />
          Email
        </a>
      </div>
    </footer>
  );
}
