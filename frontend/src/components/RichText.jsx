const SPLIT = /(\[ISI_MANUAL:[^\]]*\])/g;

/**
 * Render teks dengan penanda merah untuk setiap placeholder [ISI_MANUAL: ...].
 */
export default function RichText({ text }) {
  const value = text == null ? '' : String(text);
  const parts = value.split(SPLIT);
  return (
    <>
      {parts.map((part, index) => (
        part && part.startsWith('[ISI_MANUAL:')
          ? <span key={index} className="ph">{part}</span>
          : <span key={index}>{part}</span>
      ))}
    </>
  );
}
