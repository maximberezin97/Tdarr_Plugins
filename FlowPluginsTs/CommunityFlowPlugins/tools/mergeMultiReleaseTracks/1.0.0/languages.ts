// Maps ISO 639-2 (bibliographic and terminology), ISO 639-3 and a few macrolanguage codes to the
// ISO 639-1 code used as the canonical key. Generated from `mkvmerge --list-languages` plus the
// terminology (T) forms mkvmerge does not list. Codes with no ISO 639-1 equivalent are their own key.
const LEGACY_PAIRS = [
  'aar=aa abk=ab afr=af aka=ak alb=sq amh=am ara=ar arg=an arm=hy asm=as ava=av ave=ae aym=ay',
  'aze=az bak=ba bam=bm baq=eu bel=be ben=bn bis=bi bod=bo bos=bs bre=br bul=bg bur=my cat=ca',
  'ces=cs cha=ch che=ce chi=zh chu=cu chv=cv cmn=zh cor=kw cos=co cre=cr cym=cy cze=cs dan=da',
  'deu=de div=dv dut=nl dzo=dz ell=el eng=en epo=eo est=et eus=eu ewe=ee fao=fo fas=fa fij=fj',
  'fin=fi fra=fr fre=fr fry=fy ful=ff geo=ka ger=de gla=gd gle=ga glg=gl glv=gv gre=el grn=gn',
  'guj=gu hat=ht hau=ha hbs=sh heb=he her=hz hin=hi hmo=ho hrv=hr hun=hu hye=hy ibo=ig ice=is',
  'ido=io iii=ii iku=iu ile=ie ina=ia ind=id ipk=ik isl=is ita=it jav=jv jpn=ja kal=kl kan=kn',
  'kas=ks kat=ka kau=kr kaz=kk khm=km kik=ki kin=rw kir=ky kom=kv kon=kg kor=ko kua=kj kur=ku',
  'lao=lo lat=la lav=lv lim=li lin=ln lit=lt ltz=lb lub=lu lug=lg mac=mk mah=mh mal=ml mao=mi',
  'mar=mr may=ms mkd=mk mlg=mg mlt=mt mon=mn mri=mi msa=ms mya=my nau=na nav=nv nbl=nr nde=nd',
  'ndo=ng nep=ne nld=nl nno=nn nob=nb nor=no nya=ny oci=oc oji=oj ori=or orm=om oss=os pan=pa',
  'per=fa pli=pi pol=pl por=pt pus=ps que=qu roh=rm ron=ro rum=ro run=rn rus=ru sag=sg san=sa',
  'sin=si slk=sk slo=sk slv=sl sme=se smo=sm sna=sn snd=sd som=so sot=st spa=es sqi=sq srd=sc',
  'srp=sr ssw=ss sun=su swa=sw swe=sv tah=ty tam=ta tat=tt tel=te tgk=tg tgl=tl tha=th tib=bo',
  'tir=ti ton=to tsn=tn tso=ts tuk=tk tur=tr twi=tw uig=ug ukr=uk urd=ur uzb=uz ven=ve vie=vi',
  'vol=vo wel=cy wln=wa wol=wo xho=xh yid=yi yor=yo zha=za zho=zh zul=zu',
].join(' ');

const LEGACY_TO_CANONICAL: Record<string, string> = {};
LEGACY_PAIRS.split(' ').forEach((pair) => {
  const [from, to] = pair.split('=');
  LEGACY_TO_CANONICAL[from] = to;
});

const UNDETERMINED = new Set(['', 'und', 'mis', 'zxx', 'mul']);

const SCRIPT_BY_REGION: Record<string, string> = {
  cn: 'hans', sg: 'hans', tw: 'hant', hk: 'hant', mo: 'hant',
};

// Languages whose regional variants are different dubs rather than accents of one.
const REGION_SIGNIFICANT = new Set(['pt', 'es']);

const canonicalPrimary = (code: string): string => LEGACY_TO_CANONICAL[code] || code;

const fromIetf = (tag: string): string => {
  const parts = tag.split('-').filter((p) => p !== '');
  const primary = canonicalPrimary(parts[0]);
  if (UNDETERMINED.has(primary)) {
    return 'und';
  }
  const rest = parts.slice(1);
  if (primary === 'zh') {
    const script = rest.find((p) => p.length === 4);
    if (script) {
      return `zh-${script}`;
    }
    const region = rest.find((p) => p.length === 2 || /^\d{3}$/.test(p));
    const inferred = region ? SCRIPT_BY_REGION[region] : undefined;
    return inferred ? `zh-${inferred}` : 'zh';
  }
  if (REGION_SIGNIFICANT.has(primary)) {
    const region = rest.find((p) => /^[a-z]{2}$/.test(p) || /^\d{3}$/.test(p));
    return region ? `${primary}-${region}` : primary;
  }
  return primary;
};

/**
 * Reduce a track's language to the key used for de-duplication.
 *
 * Prefers the IETF tag (mkvmerge `language_ietf`) when present; falls back to the legacy ISO 639-2
 * `language`. Missing, empty, und, mis, zxx and mul all become 'und'. Regional variants collapse to the
 * primary language except pt/es (region kept) and zh (script kept, inferred from region where possible).
 */
export const normalizeLanguage = (
  language?: string | null,
  languageIetf?: string | null,
): string => {
  const ietf = (languageIetf || '').trim().toLowerCase();
  if (ietf !== '') {
    return fromIetf(ietf);
  }
  const legacy = (language || '').trim().toLowerCase();
  if (UNDETERMINED.has(legacy)) {
    return 'und';
  }
  return fromIetf(legacy);
};

/** Normalise one entry of the user's language priority list ("eng", "fre", "pt-BR", "zh-Hans"). */
export const normalizeLanguageToken = (token: string): string => normalizeLanguage(token, token);

/** Parse a comma-separated priority list into canonical keys, dropping blanks, und and repeats. */
export const parseLanguagePriority = (raw: string): string[] => {
  const keys: string[] = [];
  raw.split(',').forEach((token) => {
    const key = normalizeLanguageToken(token);
    if (key !== 'und' && keys.indexOf(key) === -1) {
      keys.push(key);
    }
  });
  return keys;
};

/**
 * Rank of a language key against a normalised priority list; lower is earlier. An exact match wins,
 * otherwise the primary subtag is matched (so a list entry "pt" ranks "pt-br"). Unlisted -> list length.
 */
export const languageRank = (key: string, priority: string[]): number => {
  const exact = priority.indexOf(key);
  if (exact !== -1) {
    return exact;
  }
  const primary = priority.indexOf(key.split('-')[0]);
  return primary !== -1 ? primary : priority.length;
};
