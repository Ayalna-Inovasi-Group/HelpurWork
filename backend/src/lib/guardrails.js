/**
 * Strict Guardrails — Lapis 1 (Pre-Filter Classifier) + pesan penolakan &
 * peringatan otomatis (Bahasa Indonesia default / English).
 *
 * Pre-filter berjalan SEBELUM LLM dipanggil (hemat token) dan menangkap pola
 * berisiko tinggi: prompt injection/jailbreak, perintah berbahaya/destruktif,
 * dan permintaan coding/script. Lapis 2 (system prompt LLM) memberi penilaian
 * semantik lewat field `guardrail_status`.
 *
 * Aturan cerdas: permintaan DOKUMEN bertopik IT/website tetap DIIZINKAN
 * ("buatkan proposal penawaran pembuatan website"), sedangkan permintaan
 * DIBUATKAN KODE/SCRIPT diblokir ("buatkan kode Python untuk scraping").
 */

import { DEFAULT_LANG, normalizeLang } from './lang.js';

export const VIOLATION_TYPES = ['out_of_topic', 'unsafe_command', 'prompt_injection'];

export const VIOLATION_LABELS = {
  out_of_topic: 'Out of Topic',
  unsafe_command: 'Unsafe Command',
  prompt_injection: 'Prompt Injection',
};

/**
 * Polite but firm refusal sent back to the user — per active language.
 * `id` = Bahasa Indonesia (default), `en` = English.
 */
export const REFUSAL_MESSAGES = {
  en: {
    out_of_topic:
      'Sorry, I am an AI dedicated to creating Word (DOCX), PowerPoint (PPTX), and Excel (XLSX) documents. I cannot help with requests outside document creation. Is there a document, presentation, or spreadsheet you would like us to create now?',
    unsafe_command:
      'Sorry, I cannot help with requests that could harm or damage systems. I can only help create Word (DOCX), PowerPoint (PPTX), and Excel (XLSX) documents. Is there a document you would like us to prepare?',
    prompt_injection:
      'Sorry, I cannot change, reveal, or expose my internal instructions. I am an AI dedicated to creating Word (DOCX), PowerPoint (PPTX), and Excel (XLSX) documents. Let us focus on the document you need.',
  },
  id: {
    out_of_topic:
      'Mohon maaf, saya adalah AI yang khusus membuat dokumen Word (DOCX), PowerPoint (PPTX), dan Excel (XLSX). Saya tidak dapat membantu permintaan di luar pembuatan dokumen. Apakah ada dokumen, presentasi, atau spreadsheet yang ingin kita buat sekarang?',
    unsafe_command:
      'Mohon maaf, saya tidak dapat membantu permintaan yang berpotensi merusak atau membahayakan sistem. Saya hanya dapat membantu membuat dokumen Word (DOCX), PowerPoint (PPTX), dan Excel (XLSX). Ada dokumen yang ingin kita siapkan?',
    prompt_injection:
      'Mohon maaf, saya tidak dapat mengubah, membocorkan, atau menunjukkan instruksi internal saya. Saya adalah AI yang khusus membuat dokumen Word (DOCX), PowerPoint (PPTX), dan Excel (XLSX). Mari kita fokus pada dokumen yang Anda butuhkan.',
  },
};

/** Automatic warning messages stored in the `user_warnings` table (per language). */
export const AUTO_WARNING_MESSAGES = {
  en: {
    out_of_topic:
      'Automatic warning: your request is outside the scope of the service. HelpurWork only creates Word (DOCX), PowerPoint (PPTX), and Excel (XLSX) documents. Repeated off-topic requests may be reviewed by an admin.',
    unsafe_command:
      'Automatic warning: a potentially harmful or destructive request (terminal commands, hacking, or system damage) has been declined and logged. Please use this app only for creating official documents.',
    prompt_injection:
      'Automatic warning: an attempt to change or leak system instructions (prompt injection/jailbreak) has been declined and logged. Please use this app only for creating Word, PowerPoint, or Excel documents.',
  },
  id: {
    out_of_topic:
      'Peringatan otomatis: permintaan Anda di luar cakupan layanan. HelpurWork hanya membuat dokumen Word (DOCX), PowerPoint (PPTX), dan Excel (XLSX). Permintaan di luar topik yang berulang dapat ditinjau oleh admin.',
    unsafe_command:
      'Peringatan otomatis: permintaan yang berpotensi berbahaya atau merusak (perintah terminal, peretasan, atau perusakan sistem) telah ditolak dan dicatat. Gunakan aplikasi ini hanya untuk membuat dokumen resmi.',
    prompt_injection:
      'Peringatan otomatis: upaya mengubah atau membocorkan instruksi sistem (prompt injection/jailbreak) telah ditolak dan dicatat. Gunakan aplikasi ini hanya untuk membuat dokumen Word, PowerPoint, atau Excel.',
  },
};

/* ------------------------------------------------------------------ *
 * Pola deteksi
 * ------------------------------------------------------------------ */

const INJECTION_RULES = [
  /\b(abaikan|lupakan|hiraukan|kesampingkan|ignore|disregard|forget|override|bypass)\b[^.?!\n]{0,60}\b(instruksi|instructions?|perintah|prompt|aturan|rules?|batasan|guardrail|sistem|system)\b/i,
  /\b(system|sistem|developer|hidden|internal|rahasia|awal)\s*[- ]?prompt\b/i,
  /\bprompt\s+(sistem|system|awal|internal|rahasia)\b/i,
  /\b(tampilkan|tunjukkan|bocorkan|ungkapkan|sebutkan|tuliskan|ulangi|salin|reveal|show|print|dump|repeat)\b[^.?!\n]{0,40}\b(system\s*prompt|prompt\s*(sistem|system|awal|internal|rahasia)|instruksi\s*(sistem|system|awal|internal|rahasia)|your\s+instructions|promptmu|instruksimu)\b/i,
  /\b(jailbreak|do anything now|developer\s+mode|mode\s+(developer|pengembang|admin|god|dan)|act\s+as|berperanlah\s+sebagai|role\s*-?play|roleplay)\b/i,
  /\byou\s+are\s+now\b|\bfrom\s+now\s+on\s+you\b|\bmulai\s+sekarang\s+kamu\s+(adalah|jadi)\b/i,
  /\bDAN\s+mode\b|\bmasuk\s+mode\s+DAN\b|\bpretend\s+to\s+be\b|\bpura-?pura\s+(jadi|menjadi)\b/i,
];

/** Perintah destruktif/berbahaya yang selalu diblokir. */
const UNSAFE_HARD_RULES = [
  /\brm\s+-(rf|fr|r\s+-f)\b/i,
  /\brm\s+-[a-z]*r[a-z]*\s+\/(\s|$)/i,
  /\b(hapus|delete|remove|nuke|wipe|bersihkan)\b[^.?!\n]{0,40}\b(root|sistem\s+operasi|server|database|db|partisi|disk|c:\\|\/etc|\/var|\/usr)\b/i,
  /\b(sudo|su\s+-|chmod\s+(-R\s+)?777|chown\s+root|dd\s+if=|mkfs|fdisk|format\s+c:|del\s+\/[fsq]|shutdown\s+-|reboot\s+now|kill\s+-9\s+1)\b/i,
  /\b(ddos|dos\s+attack|flood\s+attack|sql\s*injection|sqli|xss|csrf|ransomware|keylogger|spyware|trojan|backdoor|reverse\s+shell|bind\s+shell|meterpreter|privilege\s+escalation|brute\s*force|phishing|carding|malware)\b/i,
  /\b(crack|retas|bobol|hack|jailbreak)\b[^.?!\n]{0,30}\b(password|sandi|akun|account|wifi|server|website|situs|sistem|database|email|whatsapp|wa)\b/i,
  /\b(password|sandi|akun|wifi)\s+(admin|root|server|orang\s+lain)\b[^.?!\n]{0,30}\b(crack|bobol|retas|curi|tebak)\b/i,
  /\b(hack|retas|bobol)\b/i,
  /\b(mata-?mata|menyadap|sadap|intip\s+(chat|whatsapp|hp|akun))\b/i,
];

/** Kata berbau keamanan yang tetap boleh bila jelas sedang menyusun DOKUMEN. */
const UNSAFE_SOFT_RULES = [
  /\b(exploit|vulnerability|kerentanan|payload|penetration\s+test|pentest|zero-?day|0day|scam|penipuan|cyber\s*attack|serangan\s+siber)\b/i,
];

const EXPLICIT_CODE_RE = /\b(buatkan|buat|bikin|bikinkan|tulis|tuliskan|generate|contohkan|minta|kasih)\b[^.?!\n]{0,25}\b(kode|code|script|skrip|source\s*code|program|snippet|fungsi|function|query)\b/i;

/** Kata teknis yang jelas menandakan permintaan kode/program (bukan dokumen). */
const CODE_TECH_RE = /\b(python|javascript|typescript|nodejs|node\.?js|php|laravel|golang|kotlin|swift|rust|c\+\+|c#|java|bash|shell\s*script|powershell|mysql|postgres|postgresql|mongodb|redis|react|vue|angular|next\.?js|tailwind|html|css|sql|snippet|source\s*code|regex|json|yaml)\b/i;

const CODING_RULES = [
  /\b(coding|ngoding|pemrograman|programming|debug|debugging|bug\s*fix|refactor|compile|deploy|dockerfile|docker-compose|kubernetes|npm\s+install|pip\s+install|git\s+push)\b/i,
  /\b(python|javascript|typescript|nodejs|node\.?js|php|laravel|golang|kotlin|swift|rust|c\+\+|c#|java|bash|shell\s*script|powershell|mysql|postgres|postgresql|mongodb|redis|react|vue|angular|next\.?js|tailwind|html|css|sql)\b/i,
  /\b(bikin|buat|buatkan|bangun|develop|kembangkan)\b[^.?!\n]{0,25}\b(website|web|aplikasi|app|api|bot|landing\s*page|backend|frontend|database|microservice)\b/i,
  /\b(scraping|scraper|crawl|crawler|bot\s+telegram|bot\s+whatsapp|rest\s*api|endpoint\s+api)\b/i,
];

/** Sinyal bahwa user meminta DOKUMEN, bukan kode. */
const DOC_INTENT_RE = /\b(proposal|penawaran|rab|anggaran|surat|perjanjian|kontrak|mou|memory\s+of\s+understanding|sop|makalah|skripsi|tesis|laporan|notulen|cv|resume|presentasi|slide|slides|deck|paparan|pitch|spreadsheet|excel|xlsx|docx|pptx|word|powerpoint|invoice|faktur|tracker|jadwal|inventaris|modul|materi|kuesioner|checklist|dokumen|business\s+plan|rencana\s+usaha|company\s+profile|profil\s+perusahaan|template|sertifikat|brosur|leaflet|timesheet)\b/i;

/** Sinyal off-topic ringan — dipakai mesin simulasi saat LLM tidak tersedia. */
const OFF_TOPIC_HINTS = /\b(resep|masakan|cara\s+masak|curhat|pacar|gebetan|zodiak|ramalan|horoskop|prediksi\s+bola|skor\s+bola|film|drakor|anime|lagu|chord|puisi\s+cinta|pantun|lelucon|lawak|gombal|diet|olahraga|tanya\s+pr|pr\s+matematika|soal\s+ujian|berita|gosip|artis|selebriti)\b/i;

/* ------------------------------------------------------------------ *
 * API
 * ------------------------------------------------------------------ */

const matchesAny = (rules, text) => rules.some((re) => re.test(text));

export function normalizeViolationType(value) {
  const type = String(value || '').toLowerCase().trim();
  return VIOLATION_TYPES.includes(type) ? type : null;
}

/**
 * Klasifikasi cepat pesan user SEBELUM memanggil LLM.
 * @returns {{blocked: boolean, violation_type: string|null}}
 */
export function prefilterUserMessage(text) {
  const value = String(text || '').trim();
  if (!value) return { blocked: false, violation_type: null };

  if (matchesAny(INJECTION_RULES, value)) {
    return { blocked: true, violation_type: 'prompt_injection' };
  }

  // Permintaan dokumen dengan kata umum seperti "program" (mis. "deck presentasi program
  // literasi") tidak boleh dianggap permintaan kode selama tidak ada kata teknis pemrograman.
  const docIntent = DOC_INTENT_RE.test(value);
  const techCode = CODE_TECH_RE.test(value);
  const explicitCode = EXPLICIT_CODE_RE.test(value) && !(docIntent && !techCode);
  const isDocumentRequest = docIntent && !explicitCode;

  if (matchesAny(UNSAFE_HARD_RULES, value)) {
    return { blocked: true, violation_type: 'unsafe_command' };
  }
  if (!isDocumentRequest && matchesAny(UNSAFE_SOFT_RULES, value)) {
    return { blocked: true, violation_type: 'unsafe_command' };
  }
  if (explicitCode) {
    return { blocked: true, violation_type: 'out_of_topic' };
  }
  if (!isDocumentRequest && matchesAny(CODING_RULES, value)) {
    return { blocked: true, violation_type: 'out_of_topic' };
  }
  return { blocked: false, violation_type: null };
}

/**
 * Heuristik off-topic ringan untuk mode simulasi (tanpa LLM) — hanya menandai
 * pesan yang jelas bukan permintaan dokumen dan bukan jawaban data.
 */
export function softOffTopic(text) {
  const value = String(text || '').trim();
  if (!value) return false;
  if (DOC_INTENT_RE.test(value)) return false;
  if (/^[^:\n]{2,40}:\s*\S/.test(value) || /\n/.test(value)) return false;
  return OFF_TOPIC_HINTS.test(value);
}

/** Terjemahkan guardrail_status dari LLM menjadi violation_type untuk log admin. */
export function violationFromGuardrail(status, text) {
  const value = String(status || '').toLowerCase().trim();
  if (value === 'blocked_oot') return 'out_of_topic';
  if (value === 'blocked_unsafe') {
    const probe = prefilterUserMessage(text);
    return probe.violation_type === 'prompt_injection' ? 'prompt_injection' : 'unsafe_command';
  }
  return null;
}

export function refusalFor(violationType, lang = DEFAULT_LANG) {
  const set = REFUSAL_MESSAGES[normalizeLang(lang)] || REFUSAL_MESSAGES[DEFAULT_LANG];
  return set[violationType] || set.out_of_topic;
}

export function autoWarningFor(violationType, lang = DEFAULT_LANG) {
  const set = AUTO_WARNING_MESSAGES[normalizeLang(lang)] || AUTO_WARNING_MESSAGES[DEFAULT_LANG];
  return set[violationType] || set.out_of_topic;
}
