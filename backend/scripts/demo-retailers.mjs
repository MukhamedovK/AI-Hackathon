// Store locations are public. Prices, reviews and stock in the seed are demo data.
export const retailProfiles = [
  ['Korzinka', 'Oloy', 'tashkent-city', 'Amir Temur ko‘chasi, 40, Toshkent', 41.319120, 69.284608, 'https://narxbozor.uz/orgs/korzinka-alay/'],
  ['Makro', 'Mega Planet', 'tashkent-city', 'Ahmad Donish ko‘chasi, 2B, Toshkent', 41.36715, 69.29088, 'https://mapcarta.com/N6900334485'],
  ['Havas', 'Feruza', 'tashkent-city', 'Feruza ko‘chasi, Toshkent', 41.354189, 69.373774, 'https://narxbozor.uz/orgs/havas-feruza/'],
  ['Korzinka', 'Aeroport', 'tashkent-city', 'Kichik halqa yo‘li, 87A, Toshkent', 41.26997, 69.26266, 'https://mapcarta.com/N1807867306'],
  ['Korzinka', 'Buxoro-1', 'bukhara', 'Bahouddin Naqshband ko‘chasi, 149, Buxoro', 39.772625, 64.441015, 'https://yandex.uz/maps/10330/bukhara/house/Yk0YcgNhSUQCQF1jfXt2c3phYQ%3D%3D/inside/'],
  ['Havas', 'TTZ-1', 'tashkent-city', 'TTZ-1 dahasi, Lokomotiv stadioni yonida, Toshkent', 41.360012, 69.391605, 'https://narxbozor.uz/orgs/havas-ttz-1/'],
  ['Korzinka', 'Samarqand Atlas', 'samarkand', 'Buyuk Ipak Yo‘li ko‘chasi, 131B, Samarqand', 39.645980, 66.924246, 'https://yandex.com/maps/10334/samarkand/house/Yk8YfwVkS0EBQF1jfXp1dHVrZA%3D%3D/inside/'],
  ['Makro', 'Sebzor', 'tashkent-city', 'Sebzor va Nurafshon ko‘chalari kesishmasi, Toshkent', 41.34017, 69.25369, 'https://orginfo.uz/en/maps/toshkent/place/osm-n7924911985-supermarket-makro'],
  ['Korzinka', 'Angren', 'tashkent-region', 'Navoiy ko‘chasi, 1, Angren', 41.01704, 70.08218, 'https://mapcarta.com/W945334805'],
  ['Havas', 'Yalang‘och-2', 'tashkent-city', 'Yalang‘och massivi, Mirzo Ulug‘bek tumani, Toshkent', 41.348342, 69.340113, 'https://narxbozor.uz/orgs/havas-yalangach-2/'],
  ['Korzinka', 'TTZ', 'tashkent-city', 'Yuzrabot ko‘chasi, 1A, Toshkent', 41.359299, 69.386212, 'https://narxbozor.uz/orgs/korzinka-ttz/'],
  ['Makro', 'Yangi ToshMI', 'tashkent-city', 'Farobiy ko‘chasi, 448A, Toshkent', 41.349427, 69.1780838, 'https://www.infinbank.com/upload/iblock/0c1/kpcmuupw99i782ex8kra3enp9azx2vjn.pdf#page=3'],
  ['O‘zbegim', 'Feruza', 'tashkent-city', 'Mirzo Ulug‘bek shoh ko‘chasi, 120, Toshkent', 41.353518, 69.355656, 'https://narxbozor.uz/orgs/produktoriya/'],
  ['J&M Good Market', 'TTZ', 'tashkent-city', 'TTZ dahasi, Navro‘z dehqon bozori yaqinida, Toshkent', 41.355428, 69.388410, 'https://narxbozor.uz/orgs/good-market-ttz/'],
  ['Millenium Market', 'Mirzo Ulug‘bek', 'tashkent-city', 'Mirzo Ulug‘bek tumani, Toshkent', 41.325128, 69.301866, 'https://narxbozor.uz/orgs/millenium-market-mirzo-ulugbek/'],
].map(([chain, name, areaCode, address, latitude, longitude, source]) => ({
  chain, name, areaCode, address, coordinates: { latitude, longitude }, source,
}));

// Exact earlier seed labels accepted by the in-place migration.
export const previousRetailProfiles = new Map([
  [12, { chain: 'Havas', name: 'Navro‘z bozori', address: 'TTZ dahasi, Navro‘z dehqon bozori yonida, Toshkent' }],
  [13, { chain: 'Korzinka', name: 'Bo‘z bozori', address: 'Sayram ko‘chasi, 41, Toshkent' }],
  [14, { chain: 'Korzinka', name: 'Qoratosh', address: 'Qoratosh ko‘chasi, 2, Toshkent' }],
]);

export function demoCompanyName(profile, index) {
  const isChain = ['Korzinka', 'Makro', 'Havas'].includes(profile.chain);
  return index < 3 || !isChain ? profile.chain : `${profile.chain} · ${profile.name}`;
}

export const demoMarketName = 'Chorsu dehqon bozori';
