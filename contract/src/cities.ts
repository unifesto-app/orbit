// Cities for the location pickers (the web's navbar, the app's location screen), by state or union territory.
// Edit freely: the pickers sort them A to Z.
// Until the API knows which cities have events, this is a fixed list.
const byState: Record<string, string[]> = {
  "Andaman and Nicobar Islands": ["Port Blair"],
  "Andhra Pradesh": ["Amaravati", "Anantapur", "Bhimavaram", "Chittoor", "Eluru", "Guntur", "Kadapa", "Kakinada", "Kurnool", "Machilipatnam", "Nellore", "Ongole", "Proddatur", "Rajahmundry", "Srikakulam", "Tenali", "Tirupati", "Vijayawada", "Visakhapatnam", "Vizianagaram"],
  "Arunachal Pradesh": ["Itanagar"],
  Assam: ["Dibrugarh", "Guwahati", "Jorhat", "Silchar", "Tezpur"],
  Bihar: ["Bhagalpur", "Darbhanga", "Gaya", "Muzaffarpur", "Patna"],
  Chandigarh: ["Chandigarh"],
  Chhattisgarh: ["Bhilai", "Bilaspur", "Durg", "Korba", "Raipur"],
  Delhi: ["Delhi"],
  Goa: ["Margao", "Panaji", "Vasco da Gama"],
  Gujarat: ["Ahmedabad", "Anand", "Bhavnagar", "Gandhinagar", "Jamnagar", "Rajkot", "Surat", "Vadodara"],
  Haryana: ["Ambala", "Faridabad", "Gurugram", "Hisar", "Karnal", "Panipat", "Rohtak", "Sonipat"],
  "Himachal Pradesh": ["Dharamshala", "Manali", "Shimla"],
  "Jammu and Kashmir": ["Jammu", "Srinagar"],
  Jharkhand: ["Bokaro", "Dhanbad", "Jamshedpur", "Ranchi"],
  Karnataka: ["Ballari", "Belagavi", "Bengaluru", "Davanagere", "Hubballi", "Kalaburagi", "Mangaluru", "Manipal", "Mysuru", "Shivamogga", "Tumakuru", "Udupi"],
  Kerala: ["Kannur", "Kochi", "Kollam", "Kottayam", "Kozhikode", "Palakkad", "Thiruvananthapuram", "Thrissur"],
  Ladakh: ["Leh"],
  "Madhya Pradesh": ["Bhopal", "Gwalior", "Indore", "Jabalpur", "Ujjain"],
  Maharashtra: ["Amravati", "Chhatrapati Sambhajinagar", "Kolhapur", "Mumbai", "Nagpur", "Nashik", "Navi Mumbai", "Pune", "Solapur", "Thane"],
  Manipur: ["Imphal"],
  Meghalaya: ["Shillong"],
  Mizoram: ["Aizawl"],
  Nagaland: ["Dimapur", "Kohima"],
  Odisha: ["Berhampur", "Bhubaneswar", "Cuttack", "Puri", "Rourkela"],
  Puducherry: ["Puducherry"],
  Punjab: ["Amritsar", "Bathinda", "Jalandhar", "Ludhiana", "Mohali", "Patiala"],
  Rajasthan: ["Ajmer", "Bikaner", "Jaipur", "Jodhpur", "Kota", "Udaipur"],
  Sikkim: ["Gangtok"],
  "Tamil Nadu": ["Chennai", "Coimbatore", "Erode", "Madurai", "Salem", "Thanjavur", "Tiruchirappalli", "Tirunelveli", "Tiruppur", "Vellore"],
  Telangana: ["Adilabad", "Hyderabad", "Karimnagar", "Khammam", "Mahabubnagar", "Nalgonda", "Nizamabad", "Ramagundam", "Siddipet", "Suryapet", "Warangal"],
  Tripura: ["Agartala"],
  "Uttar Pradesh": ["Agra", "Aligarh", "Bareilly", "Ghaziabad", "Gorakhpur", "Greater Noida", "Kanpur", "Lucknow", "Meerut", "Noida", "Prayagraj", "Varanasi"],
  Uttarakhand: ["Dehradun", "Haridwar", "Nainital", "Rishikesh", "Roorkee"],
  "West Bengal": ["Asansol", "Durgapur", "Howrah", "Kharagpur", "Kolkata", "Siliguri"],
};

export type City = { name: string; state: string };

export const allCities: City[] = Object.entries(byState)
  .flatMap(([state, names]) => names.map((name) => ({ name, state })))
  .sort((a, b) => a.name.localeCompare(b.name, "en"));

const find = (name: string) => allCities.find((c) => c.name === name)!;

// Orbit is open across India (owner, 20 Nov 2026: "Making it available all over india. instead of restricting to HYD").
// Hyderabad first, then the biggest cities. The first six are the Event Request form's city choices.
export const popularCities: City[] = ["Hyderabad", "Mumbai", "Delhi", "Bengaluru", "Kolkata", "Chennai", "Ahmedabad", "Pune", "Surat", "Jaipur", "Lucknow", "Kanpur"].map(find);

// A city's old, short and other common names, for the search only: the pickers show and keep the name in the list above.
export const otherNames: Record<string, string[]> = {
  Ahmedabad: ["Amdavad"],
  Anantapur: ["Anantapuramu"],
  Ballari: ["Bellary"],
  Bathinda: ["Bhatinda"],
  Belagavi: ["Belgaum"],
  Bengaluru: ["Bangalore"],
  Berhampur: ["Brahmapur"],
  Chennai: ["Madras"],
  "Chhatrapati Sambhajinagar": ["Aurangabad"],
  Coimbatore: ["Kovai"],
  Davanagere: ["Davangere"],
  Delhi: ["New Delhi"],
  Dharamshala: ["Dharamsala"],
  Gurugram: ["Gurgaon"],
  Guwahati: ["Gauhati"],
  Hisar: ["Hissar"],
  Hubballi: ["Hubli"],
  Hyderabad: ["Secunderabad"],
  Jabalpur: ["Jubbulpore"],
  Jalandhar: ["Jullundur"],
  Jamshedpur: ["Tatanagar"],
  Kadapa: ["Cuddapah"],
  Kalaburagi: ["Gulbarga"],
  Kannur: ["Cannanore"],
  Kanpur: ["Cawnpore"],
  Kochi: ["Cochin"],
  Kolkata: ["Calcutta"],
  Kollam: ["Quilon"],
  Kozhikode: ["Calicut"],
  Machilipatnam: ["Masulipatnam"],
  Mahabubnagar: ["Mahbubnagar"],
  Mangaluru: ["Mangalore"],
  Margao: ["Madgaon"],
  Mohali: ["SAS Nagar"],
  Mumbai: ["Bombay"],
  Mysuru: ["Mysore"],
  Nashik: ["Nasik"],
  "Navi Mumbai": ["New Bombay"],
  Palakkad: ["Palghat"],
  Panaji: ["Panjim"],
  "Port Blair": ["Sri Vijaya Puram"],
  Prayagraj: ["Allahabad"],
  Puducherry: ["Pondicherry", "Pondy"],
  Pune: ["Poona"],
  Rajahmundry: ["Rajamahendravaram"],
  Shimla: ["Simla"],
  Shivamogga: ["Shimoga"],
  Solapur: ["Sholapur"],
  Sonipat: ["Sonepat"],
  Thanjavur: ["Tanjore"],
  Thiruvananthapuram: ["Trivandrum"],
  Thrissur: ["Trichur"],
  Tiruchirappalli: ["Trichy", "Tiruchi"],
  Tirunelveli: ["Nellai"],
  Tiruppur: ["Tirupur"],
  Tumakuru: ["Tumkur"],
  Vadodara: ["Baroda"],
  Varanasi: ["Banaras", "Benares", "Kashi"],
  Vijayawada: ["Bezawada"],
  Visakhapatnam: ["Vizag"],
};

// Cities where every typed word is in the name, another name or the state ("bangalore", "hyderabad, telangana").
// A name or another name that starts with a typed word comes first.
export function searchCities(query: string): City[] {
  const words = query.toLowerCase().split(/[\s,]+/).filter(Boolean);
  if (!words.length) return [];
  const names = (c: City) => [c.name, ...(otherNames[c.name] ?? [])].map((n) => n.toLowerCase());
  const hits = allCities.filter((c) => words.every((w) => [...names(c), c.state.toLowerCase()].some((n) => n.includes(w))));
  const starts = (c: City) => (names(c).some((n) => words.some((w) => n.startsWith(w))) ? 0 : 1);
  return hits.sort((a, b) => starts(a) - starts(b));
}
