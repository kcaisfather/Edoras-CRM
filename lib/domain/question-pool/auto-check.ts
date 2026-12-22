/**
 * Otomatik onaydan önceki mekanik kontrol (saf). 22.12 denetimi: ön inceleme (Haiku) cevabı doğru bulduğu için onayladı ama
 * öğrencinin gördüğü açıklama yanlış şıkkı gösteriyordu ya da formül ekranda bozuk çıkıyordu. Burada sorun bulunan soru
 * kendiliğinden ONAYLANMAZ, insan kuyruğunda kalır; insan onayını engellemez.
 *
 * Harf atfı, harf anahtarla tutsa bile insana kalır: modelin yazdığı harflerin çoğu saklanan şık sırasıyla uyuşmuyor.
 */
import type { QuestionBody } from "./rules";

// Türkçe harfler `\b` sınırına uymaz; sınır elle yazılır.
const START = "(?<![\\p{L}\\p{N}])";

const LETTER_REFERENCES = [
  // "B seçeneği", "C şıkkında", "(D) seçeneği", "A ve B şıkları"
  new RegExp(`${START}[A-E]\\)?['’]?\\s+(?:seçene[kğ]|şık)`, "u"),
  // "doğru cevap A'dır", "cevap: C", "doğru seçenek E"
  new RegExp(`${START}(?:cevap|cevabı|yanıt|yanıtı|seçenek|şık)\\s*:?\\s*\\(?[A-E](?:\\)|['’]|\\s*[.,;]|\\s*$)`, "imu"),
  // "vurgulanmıştır (A), ... (C)": en az iki parantezli harf (tek "(A)" bir küme ya da nokta adı olabilir)
  /\([A-E]\)[\s\S]*\([A-E]\)/u,
  // "ikinci seçenek", "son şık"
  new RegExp(`${START}(?:ilk|birinci|ikinci|üçüncü|dördüncü|beşinci|son)\\s+(?:seçene[kğ]|şık)`, "iu"),
];

const MODEL_NOTES = [
  /dogru_index|doğru_index/iu,
  new RegExp(`${START}(?:şık(?:lar)?|seçenekler)[ıi]?\\s+(?:güncellen|güncelle|düzenle|düzelt|değiştir)`, "iu"),
  new RegExp(`${START}düzeltme\\s*:`, "iu"),
];

/** Panelin formül çeviricisinin (`YKS/lib/math-text.ts`) tanıdığı komutlar; orada yeni komut tanınırsa buraya da eklenir. */
const KNOWN_COMMANDS = new Set(
  (
    "cdot times div pm mp ast star bullet le leq leqslant ge geq geqslant ne neq approx equiv sim simeq cong propto ll gg " +
    "infty to rightarrow longrightarrow leftarrow longleftarrow gets Rightarrow Longrightarrow implies Leftarrow Leftrightarrow iff " +
    "leftrightarrow rightleftharpoons leftrightharpoons uparrow downarrow angle measuredangle triangle square perp parallel mid " +
    "in notin ni subset subseteq supset supseteq cup cap setminus emptyset varnothing forall exists neg lnot land lor wedge vee " +
    "sum prod int oint partial nabla ldots dots cdots vdots ddots prime circ degree celsius therefore because lvert rvert vert " +
    "lVert rVert Vert langle rangle lfloor rfloor lceil rceil hbar ell alpha beta gamma delta epsilon varepsilon zeta eta theta " +
    "vartheta iota kappa lambda mu nu xi pi varpi rho varrho sigma varsigma tau upsilon phi varphi chi psi omega Gamma Delta Theta " +
    "Lambda Xi Pi Sigma Upsilon Phi Psi Omega quad qquad space enspace thinspace " +
    "sin cos tan cot sec csc arcsin arccos arctan sinh cosh tanh log ln lg exp lim max min sup inf det gcd deg mod bmod " +
    "text textrm textnormal textup textbf textit textsf texttt mbox hbox mathrm mathbf mathit mathsf mathtt mathcal mathscr mathfrak " +
    "boldsymbol bm operatorname displaystyle textstyle ce pu underline emph " +
    "left right big Big bigg Bigg bigl bigr Bigl Bigr biggl biggr middle limits nolimits scriptstyle nonumber notag " +
    "overline bar vec overrightarrow hat widehat tilde widetilde dot ddot " +
    "frac dfrac tfrac cfrac sqrt binom dbinom tbinom mathbb begin end"
  ).split(" ")
);

// Panelle aynı parça tanımı: $$..$$, \[..\], \(..\), $..$
const MATH_SEGMENT = /\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|\$(?!\s)(?:\\\$|[^$\n])+?(?<!\s)\$(?!\d)/g;
// Dolarsız yazılmış `\komut{...}`: panel bunu da çevirir.
const LOOSE_COMMAND = /\\[A-Za-z]+(?:\s*\[[^\]]*\])?(?:\s*\{(?:[^{}]|\{[^{}]*\})*\})*(?:\^\{?[^\s{}]*\}?|_\{?[^\s{}]*\}?)?/g;

function bracesBalanced(math: string): boolean {
  let depth = 0;
  for (const ch of math.replace(/\\[{}]/g, "")) {
    if (ch === "{") depth++;
    else if (ch === "}" && --depth < 0) return false;
  }
  return depth === 0;
}

/** Metnin öğrenci ekranında bozuk çıkacak formülü var mı? */
export function hasBrokenFormula(text: string): boolean {
  for (const [, name] of text.matchAll(/\\([A-Za-z]+)/g)) if (!KNOWN_COMMANDS.has(name)) return true;
  if ((text.match(MATH_SEGMENT) ?? []).some((segment) => !bracesBalanced(segment))) return true;
  const outside = text.replace(MATH_SEGMENT, " ").replace(LOOSE_COMMAND, " ");
  // Düz yazılmış küme "{2, 5, a}" ve "x^2" okunur; bozuk olan dolarsız kalmış LaTeX parçalarıdır.
  return /[$\\]|\{,\}|[\^_]\{/.test(outside);
}

// Yunan harfleri formülde olağan; bunların dışındaki yabancı yazı modelin kaymasıdır.
const FOREIGN_LETTERS = /[\p{Script=Arabic}\p{Script=Cyrillic}\p{Script=Hebrew}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}əƏ]/u;

/** Sorunun kendiliğinden onaylanmasını engelleyen nedenler; boş = sorun yok. */
export function questionAutoCheckIssues(body: QuestionBody): string[] {
  const issues: string[] = [];
  const explanation = body.explanation ?? "";
  const texts = [body.stem, ...body.options, explanation];
  if (LETTER_REFERENCES.some((re) => re.test(explanation))) issues.push("açıklamada şık harfi ya da sırası geçiyor");
  if (MODEL_NOTES.some((re) => re.test(explanation))) issues.push("açıklamada modelin kendi notu kalmış");
  if (texts.some(hasBrokenFormula)) issues.push("formül bozuk görünecek");
  if (texts.some((t) => FOREIGN_LETTERS.test(t))) issues.push("yabancı harf var");
  // Büyük/küçük harf farkı bazen sorunun kendisidir (n / N): yalnız boşluk farkı yok sayılır.
  if (new Set(body.options.map((o) => o.replace(/\s+/g, " ").trim())).size < body.options.length) issues.push("iki şık aynı");
  return issues;
}
