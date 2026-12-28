// Renders the assistant's small markdown subset (**bold**, "- " bullets)
// purely as React JSX text nodes — zero dangerouslySetInnerHTML.
function renderInline(text, keyPrefix) {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, idx) => {
    if (!part) return null;
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <strong key={`${keyPrefix}-${idx}`} className="font-semibold">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <span key={`${keyPrefix}-${idx}`}>{part.replace(/\*([^*]+)\*/g, "$1")}</span>;
  });
}

export function ChatbotMessage({ role, text }) {
  if (role !== "assistant") {
    return <p className="whitespace-pre-wrap text-[13px] leading-relaxed">{text}</p>;
  }

  const blocks = [];
  let listItems = [];

  const flushList = (key) => {
    if (!listItems.length) return;
    blocks.push(
      <ul key={key} className="mt-1.5 list-disc space-y-1 pl-4 text-[13px] leading-relaxed">
        {listItems.map((item, i) => (
          <li key={i}>{renderInline(item, `${key}-${i}`)}</li>
        ))}
      </ul>,
    );
    listItems = [];
  };

  String(text ?? "")
    .split(/\n+/)
    .forEach((rawLine, idx) => {
      const line = rawLine.trim();
      if (!line) {
        flushList(`list-${idx}`);
        return;
      }
      const bullet = line.match(/^[-\u2022]\s+(.*)$/);
      if (bullet) {
        listItems.push(bullet[1]);
      } else {
        flushList(`list-${idx}`);
        blocks.push(
          <p key={`p-${idx}`} className="text-[13px] leading-relaxed">
            {renderInline(line.replace(/^#{1,6}\s+/, ""), `p-${idx}`)}
          </p>,
        );
      }
    });
  flushList("list-end");

  return <div className="space-y-1.5">{blocks}</div>;
}
