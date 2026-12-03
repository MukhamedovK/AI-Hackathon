import korzinka from '../assets/retailers/korzinka.png'
import havas from '../assets/retailers/havas.svg'
import makro from '../assets/retailers/makro.svg'

// Destinations are verified HTTPS sites, independent of any listing text.
const retailers = [
  { pattern: /^(?:korzinka|корзинка)(?=$|[\s.·—–-])/u, id: 'korzinka', logo: korzinka, website: 'https://www.korzinka.uz/' },
  { pattern: /^(?:havas(?:food)?|хавас|ҳавас)(?=$|[\s.·—–-])/u, id: 'havas', logo: havas, website: 'https://havasfood.uz/' },
  { pattern: /^(?:makro(?:market)?|макро)(?=$|[\s.·—–-])/u, id: 'makro', logo: makro, website: 'https://makromarket.uz/' },
]

export const normalizeRetailerName = (name) => (name ?? '').normalize('NFKC').trim().toLowerCase()
export const findRetailerBrand = (name) => retailers.find(({ pattern }) => pattern.test(normalizeRetailerName(name)))
