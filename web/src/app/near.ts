// The nearest city on Orbit's list to a position, worked out in the browser: no geocoder, and the position goes nowhere.
// City centres to about 1 km, from GeoNames (geonames.org, CC BY 4.0). A city added to contract's cities.ts needs its
// point here; near.test.ts fails without it.
export const POINTS: Record<string, [lat: number, lng: number]> = {
  Adilabad: [19.67, 78.54],
  Agartala: [23.84, 91.28],
  Agra: [27.18, 78.02],
  Ahmedabad: [23.03, 72.59],
  Aizawl: [23.73, 92.72],
  Ajmer: [26.45, 74.64],
  Aligarh: [27.88, 78.07],
  Amaravati: [16.51, 80.52],
  Ambala: [30.36, 76.8],
  Amravati: [20.93, 77.75],
  Amritsar: [31.62, 74.88],
  Anand: [22.55, 72.96],
  Anantapur: [14.68, 77.61],
  Asansol: [23.68, 86.98],
  Ballari: [15.14, 76.92],
  Bareilly: [28.37, 79.43],
  Bathinda: [30.21, 74.94],
  Belagavi: [15.85, 74.5],
  Bengaluru: [12.97, 77.59],
  Berhampur: [19.31, 84.79],
  Bhagalpur: [25.24, 86.97],
  Bhavnagar: [21.76, 72.15],
  Bhilai: [21.21, 81.43],
  Bhimavaram: [16.54, 81.52],
  Bhopal: [23.25, 77.4],
  Bhubaneswar: [20.27, 85.83],
  Bikaner: [28.02, 73.31],
  Bilaspur: [22.08, 82.16],
  Bokaro: [23.67, 86.15],
  Chandigarh: [30.74, 76.79],
  Chennai: [13.09, 80.28],
  "Chhatrapati Sambhajinagar": [19.88, 75.34],
  Chittoor: [13.21, 79.1],
  Coimbatore: [11.01, 76.97],
  Cuttack: [20.46, 85.88],
  Darbhanga: [26.15, 85.9],
  Davanagere: [14.47, 75.93],
  Dehradun: [30.32, 78.03],
  Delhi: [28.65, 77.23],
  Dhanbad: [23.8, 86.43],
  Dharamshala: [32.22, 76.32],
  Dibrugarh: [27.48, 94.91],
  Dimapur: [25.91, 93.72],
  Durg: [21.19, 81.28],
  Durgapur: [23.52, 87.31],
  Eluru: [16.71, 81.1],
  Erode: [11.34, 77.73],
  Faridabad: [28.41, 77.31],
  Gandhinagar: [23.22, 72.68],
  Gangtok: [27.33, 88.61],
  Gaya: [24.8, 85],
  Ghaziabad: [28.67, 77.44],
  Gorakhpur: [26.77, 83.37],
  "Greater Noida": [28.5, 77.54],
  Guntur: [16.3, 80.46],
  Gurugram: [28.46, 77.03],
  Guwahati: [26.18, 91.75],
  Gwalior: [26.23, 78.17],
  Haridwar: [29.95, 78.16],
  Hisar: [29.15, 75.72],
  Howrah: [22.58, 88.32],
  Hubballi: [15.35, 75.13],
  Hyderabad: [17.38, 78.46],
  Imphal: [24.81, 93.94],
  Indore: [22.72, 75.83],
  Itanagar: [27.09, 93.61],
  Jabalpur: [23.17, 79.95],
  Jaipur: [26.92, 75.79],
  Jalandhar: [31.33, 75.58],
  Jammu: [32.74, 74.86],
  Jamnagar: [22.47, 70.07],
  Jamshedpur: [22.8, 86.19],
  Jodhpur: [26.27, 73.01],
  Jorhat: [26.76, 94.2],
  Kadapa: [14.48, 78.82],
  Kakinada: [16.96, 82.24],
  Kalaburagi: [17.34, 76.84],
  Kannur: [11.87, 75.36],
  Kanpur: [26.47, 80.35],
  Karimnagar: [18.44, 79.13],
  Karnal: [29.69, 76.98],
  Khammam: [17.25, 80.14],
  Kharagpur: [22.34, 87.33],
  Kochi: [9.94, 76.26],
  Kohima: [25.67, 94.11],
  Kolhapur: [16.7, 74.23],
  Kolkata: [22.56, 88.36],
  Kollam: [8.88, 76.58],
  Korba: [22.35, 82.7],
  Kota: [25.18, 75.84],
  Kottayam: [9.59, 76.52],
  Kozhikode: [11.25, 75.78],
  Kurnool: [15.83, 78.04],
  Leh: [34.17, 77.58],
  Lucknow: [26.84, 80.92],
  Ludhiana: [30.91, 75.85],
  Machilipatnam: [16.19, 81.14],
  Madurai: [9.92, 78.12],
  Mahabubnagar: [16.74, 77.98],
  Manali: [32.26, 77.17],
  Mangaluru: [12.92, 74.86],
  Manipal: [13.35, 74.78],
  Margao: [15.28, 73.96],
  Meerut: [28.98, 77.71],
  Mohali: [30.68, 76.72],
  Mumbai: [19.07, 72.88],
  Muzaffarpur: [26.12, 85.39],
  Mysuru: [12.3, 76.64],
  Nagpur: [21.15, 79.08],
  Nainital: [29.4, 79.45],
  Nalgonda: [17.05, 79.27],
  Nashik: [20, 73.79],
  "Navi Mumbai": [19.04, 73.02],
  Nellore: [14.45, 79.99],
  Nizamabad: [18.67, 78.1],
  Noida: [28.58, 77.33],
  Ongole: [15.5, 80.04],
  Palakkad: [10.77, 76.65],
  Panaji: [15.49, 73.83],
  Panipat: [29.39, 76.97],
  Patiala: [30.34, 76.39],
  Patna: [25.59, 85.14],
  "Port Blair": [11.67, 92.74],
  Prayagraj: [25.44, 81.84],
  Proddatur: [14.75, 78.55],
  Puducherry: [11.93, 79.83],
  Pune: [18.52, 73.86],
  Puri: [19.8, 85.82],
  Raipur: [21.23, 81.63],
  Rajahmundry: [17.01, 81.78],
  Rajkot: [22.29, 70.79],
  Ramagundam: [18.8, 79.45],
  Ranchi: [23.34, 85.31],
  Rishikesh: [30.11, 78.29],
  Rohtak: [28.89, 76.59],
  Roorkee: [29.87, 77.89],
  Rourkela: [22.22, 84.86],
  Salem: [11.65, 78.16],
  Shillong: [25.57, 91.88],
  Shimla: [31.1, 77.17],
  Shivamogga: [13.93, 75.57],
  Siddipet: [18.1, 78.85],
  Silchar: [24.83, 92.8],
  Siliguri: [26.71, 88.43],
  Solapur: [17.67, 75.91],
  Sonipat: [28.99, 77.02],
  Srikakulam: [18.3, 83.9],
  Srinagar: [34.09, 74.81],
  Surat: [21.2, 72.83],
  Suryapet: [17.14, 79.62],
  Tenali: [16.24, 80.64],
  Tezpur: [26.63, 92.8],
  Thane: [19.2, 72.96],
  Thanjavur: [10.79, 79.14],
  Thiruvananthapuram: [8.49, 76.95],
  Thrissur: [10.52, 76.22],
  Tiruchirappalli: [10.82, 78.7],
  Tirunelveli: [8.73, 77.68],
  Tirupati: [13.64, 79.42],
  Tiruppur: [11.12, 77.35],
  Tumakuru: [13.34, 77.1],
  Udaipur: [24.59, 73.71],
  Udupi: [13.33, 74.75],
  Ujjain: [23.18, 75.78],
  Vadodara: [22.3, 73.21],
  Varanasi: [25.32, 83.01],
  "Vasco da Gama": [15.4, 73.82],
  Vellore: [12.92, 79.13],
  Vijayawada: [16.51, 80.65],
  Visakhapatnam: [17.68, 83.2],
  Vizianagaram: [18.12, 83.41],
  Warangal: [18, 79.58],
};

// Big cities beside other listed ones need more than a centre, or Saket reads as Noida and Borivali as Thane.
const MORE: [name: string, lat: number, lng: number][] = [
  ["Delhi", 28.52, 77.21], // Saket
  ["Delhi", 28.55, 77.25], // Nehru Place
  ["Delhi", 28.5, 77.3], // Badarpur
  ["Delhi", 28.53, 77.15], // Vasant Kunj
  ["Delhi", 28.59, 77.05], // Dwarka
  ["Delhi", 28.61, 76.98], // Najafgarh
  ["Delhi", 28.61, 77.3], // Mayur Vihar
  ["Delhi", 28.74, 77.11], // Rohini
  ["Delhi", 28.84, 77.09], // Narela
  ["Gurugram", 28.49, 77.09], // Cyber City
  ["Ghaziabad", 28.64, 77.37], // Indirapuram
  ["Noida", 28.62, 77.36], // Sector 62
  ["Mumbai", 19.12, 72.85], // Andheri
  ["Mumbai", 19.19, 72.85], // Malad
  ["Mumbai", 19.23, 72.86], // Borivali
  ["Mumbai", 19.25, 72.86], // Dahisar
  ["Mumbai", 19.17, 72.95], // Mulund
  ["Mumbai", 19.12, 72.91], // Powai
  ["Thane", 19.26, 72.97], // Ghodbunder Road
  ["Kolkata", 22.5, 88.31], // Behala
];

const FAR = 100; // km: past this no city on the list is "yours"

export function nearestCity(lat: number, lng: number): string | undefined {
  // Flat-earth km: plenty for "which is nearest" within 100 km
  const km = (a: number, b: number) => Math.hypot(a - lat, (b - lng) * Math.cos((lat * Math.PI) / 180)) * 111.2;
  let name: string | undefined;
  let best = FAR;
  for (const [n, a, b] of [...Object.entries(POINTS).map(([n, p]) => [n, ...p] as const), ...MORE]) {
    const d = km(a, b);
    if (d < best) [name, best] = [n, d];
  }
  return name;
}
