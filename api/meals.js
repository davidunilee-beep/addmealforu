// 제주서중학교 점심 급식(NEIS 교육정보 개방 포털)을 월 단위로 가져옵니다.
// Vercel 환경변수 NEIS_API_KEY가 있으면 한 번에, 없으면 주 단위(최대 5건)로 나눠 요청합니다.
const OFFICE = 'T10';        // 제주특별자치도교육청
const SCHOOL = '9296016';    // 제주서중학교
const ENDPOINT = 'https://open.neis.go.kr/hub/mealServiceDietInfo';
const FIELDS = ['MLSV_YMD', 'DDISH_NM', 'CAL_INFO', 'NTR_INFO'];

function ranges(month, hasKey) {
  const y = Number(month.slice(0, 4)), m = Number(month.slice(4));
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const ymd = d => month + String(d).padStart(2, '0');
  if (hasKey) return [[ymd(1), ymd(last)]];
  const out = [];
  for (let d = 1; d <= last; d++) {
    const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
    if (dow === 0 || dow === 6) continue;
    if (!out.length || dow === 1) out.push([ymd(d), ymd(d)]);
    else out[out.length - 1][1] = ymd(d);
  }
  return out;
}

async function fetchRange([from, to], key) {
  const params = new URLSearchParams({
    Type: 'json', pIndex: '1', pSize: key ? '100' : '5',
    ATPT_OFCDC_SC_CODE: OFFICE, SD_SCHUL_CODE: SCHOOL, MMEAL_SC_CODE: '2',
    MLSV_FROM_YMD: from, MLSV_TO_YMD: to,
  });
  if (key) params.set('KEY', key);
  const response = await fetch(`${ENDPOINT}?${params}`, { signal: AbortSignal.timeout(7000) });
  if (!response.ok) throw new Error('NEIS HTTP ' + response.status);
  const body = await response.json();
  if (body.mealServiceDietInfo) return body.mealServiceDietInfo[1].row;
  if (body.RESULT?.CODE === 'INFO-200') return []; // 해당 기간 급식 없음(방학 등)
  throw new Error('NEIS ' + (body.RESULT?.CODE || 'unknown response'));
}

module.exports = async (req, res) => {
  const month = String(req.query.month || '');
  if (!/^20\d{2}(0[1-9]|1[0-2])$/.test(month)) {
    return res.status(400).json({ error: 'month=YYYYMM 형식이 필요합니다.' });
  }
  const key = process.env.NEIS_API_KEY;
  try {
    const rows = (await Promise.all(ranges(month, key).map(r => fetchRange(r, key)))).flat();
    const lunches = rows.map(row => Object.fromEntries(FIELDS.map(f => [f, String(row[f] || '')])));
    res.setHeader('Cache-Control', 's-maxage=21600, stale-while-revalidate=3600');
    return res.status(200).json({ month, lunches });
  } catch (error) {
    console.error(error);
    res.setHeader('Cache-Control', 'no-store');
    return res.status(502).json({ error: '급식 자료를 가져오지 못했습니다.' });
  }
};
