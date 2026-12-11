import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

/**
 * Starter catalogue: names and units only, never prices. Shops import what they
 * sell and price it themselves. Idempotent — safe to run repeatedly.
 */
type SeedItem = [name: string, nameSw: string, unit: string, category: string, aliases: string];

const items: SeedItem[] = [
  // Food
  ["Sugar", "Sukari", "kg", "Food", "sukari,shugari,sugar"],
  ["Rice", "Mchele", "kg", "Food", "mchele,rice"],
  ["Maize flour", "Unga wa mahindi", "kg", "Food", "unga,sembe,maize flour"],
  ["Wheat flour", "Unga wa ngano", "kg", "Food", "ngano,wheat flour"],
  ["Cooking oil", "Mafuta ya kupikia", "litre", "Food", "mafuta,cooking oil"],
  ["Salt", "Chumvi", "kg", "Food", "chumvi,salt"],
  ["Beans", "Maharage", "kg", "Food", "maharage,beans"],
  ["Lentils", "Dengu", "kg", "Food", "dengu,lentils"],
  ["Maize", "Mahindi", "kg", "Food", "mahindi,maize"],
  ["Cassava flour", "Unga wa muhogo", "kg", "Food", "muhogo,cassava"],
  ["Groundnuts", "Karanga", "kg", "Food", "karanga,groundnuts"],
  ["Sesame", "Ufuta", "kg", "Food", "ufuta,sesame"],
  ["Eggs", "Mayai", "pcs", "Food", "mayai,eggs"],
  ["Milk", "Maziwa", "litre", "Food", "maziwa,milk"],
  ["Sugar cane", "Miwa", "pcs", "Food", "miwa"],
  ["Bananas", "Ndizi", "kg", "Food", "ndizi,bananas"],
  ["Cassava", "Muhogo", "kg", "Food", "muhogo"],
  ["Sweet potatoes", "Viazi vitamu", "kg", "Food", "viazi vitamu"],
  ["Irish potatoes", "Viazi mviringo", "kg", "Food", "viazi"],
  ["Tomatoes", "Nyanya", "kg", "Food", "nyanya,tomatoes"],
  ["Onions", "Vitunguu", "kg", "Food", "vitunguu,onions"],
  ["Cabbage", "Kabeji", "pcs", "Food", "kabeji,cabbage"],
  ["Dried fish", "Samaki wa kukaushwa", "kg", "Food", "samaki,dried fish"],
  ["Chicken", "Kuku", "pcs", "Food", "kuku,chicken"],
  ["Beef", "Nyama ya ng'ombe", "kg", "Food", "nyama,beef"],
  ["Goat meat", "Nyama ya mbuzi", "kg", "Food", "mbuzi,goat"],
  ["Tea leaves", "Majani ya chai", "pcs", "Food", "chai,tea"],
  ["Cocoa", "Kakao", "kg", "Food", "kakao,cocoa"],

  // Drinks
  ["Soda", "Soda", "pcs", "Drinks", "soda,soft drink"],
  ["Bottled water", "Maji ya chupa", "pcs", "Drinks", "maji,water"],
  ["Juice", "Juisi", "pcs", "Drinks", "juisi,juice"],
  ["Energy drink", "Kinywaji cha nishati", "pcs", "Drinks", "energy drink"],
  ["Beer", "Bia", "pcs", "Drinks", "bia,beer"],

  // Household
  ["Bar soap", "Sabuni ya bar", "pcs", "Household", "sabuni,soap"],
  ["Washing powder", "Sabuni ya unga", "kg", "Household", "sabuni ya unga,omo"],
  ["Detergent", "Dawa ya kufulia", "litre", "Household", "deterjent"],
  ["Toothpaste", "Dawa ya meno", "pcs", "Household", "dawa ya meno"],
  ["Toothbrush", "Mswaki", "pcs", "Household", "mswaki"],
  ["Toilet paper", "Karatasi ya choo", "pcs", "Household", "karatasi,satani"],
  ["Matches", "Kibiriti", "box", "Household", "kibiriti,matches"],
  ["Candles", "Mishumaa", "pcs", "Household", "mishumaa,candles"],
  ["Kerosene", "Mafuta ya taa", "litre", "Household", "mafuta ya taa,kerosene"],
  ["Charcoal", "Mkaa", "bag", "Household", "mkaa,charcoal"],
  ["Firewood", "Kuni", "bag", "Household", "kuni,firewood"],
  ["Mosquito coil", "Dawa ya mbu", "box", "Household", "dawa ya mbu"],
  ["Floor cleaner", "Dawa ya sakafu", "litre", "Household", "cleaner"],
  ["Scrubbing brush", "Brashi ya kusugua", "pcs", "Household", "brashi"],
  ["Buckets", "Ndoo", "pcs", "Household", "ndoo,bucket"],
  ["Basins", "Bakuli", "pcs", "Household", "bakuli,basin"],
  ["Jerry cans", "Madumu", "pcs", "Household", "dumu,jerry can"],
  ["Plates", "Sahani", "pcs", "Household", "sahani,plate"],
  ["Cups", "Vikombe", "pcs", "Household", "kikombe,cup"],
  ["Spoons", "Vijiko", "pcs", "Household", "kijiko,spoon"],

  // Building
  ["Cement", "Saruji", "bag", "Building", "saruji,cement"],
  ["Sand", "Mchanga", "bag", "Building", "mchanga,sand"],
  ["Gravel", "Kokoto", "bag", "Building", "kokoto,gravel"],
  ["Iron sheets", "Mabati", "pcs", "Building", "mabati,iron sheets"],
  ["Nails", "Misumari", "kg", "Building", "misumari,nails"],
  ["Roofing nails", "Misumari ya mabati", "kg", "Building", "misumari ya mabati"],
  ["Timber", "Mbao", "pcs", "Building", "mbao,timber"],
  ["Paint", "Rangi", "litre", "Building", "rangi,paint"],
  ["Wire mesh", "Waya wa matundu", "pcs", "Building", "waya"],
  ["PVC pipes", "Mabomba ya PVC", "pcs", "Building", "bomba,pipe"],
  ["Door hinges", "Bawaba", "pcs", "Building", "bawaba,hinge"],
  ["Padlock", "Kufuli", "pcs", "Building", "kufuli,padlock"],

  // Farm
  ["Fertiliser", "Mbolea", "bag", "Farm", "mbolea,fertiliser"],
  ["Urea", "Urea", "bag", "Farm", "urea"],
  ["Maize seed", "Mbegu za mahindi", "kg", "Farm", "mbegu,seed"],
  ["Bean seed", "Mbegu za maharage", "kg", "Farm", "mbegu za maharage"],
  ["Pesticide", "Dawa ya wadudu", "litre", "Farm", "dawa ya wadudu,pesticide"],
  ["Herbicide", "Dawa ya magugu", "litre", "Farm", "dawa ya magugu"],
  ["Animal feed", "Chakula cha mifugo", "bag", "Farm", "chakula cha mifugo,feed"],
  ["Chicken feed", "Chakula cha kuku", "kg", "Farm", "chakula cha kuku"],
  ["Veterinary drug", "Dawa ya mifugo", "pcs", "Farm", "dawa ya mifugo"],
  ["Watering can", "Kisima cha kumwagilia", "pcs", "Farm", "kisima"],
  ["Hoe", "Jembe", "pcs", "Farm", "jembe,hoe"],
  ["Panga", "Panga", "pcs", "Farm", "panga,machete"],

  // Stationery
  ["Exercise books", "Vitabu vya kufanyia kazi", "pcs", "Stationery", "daftari,exercise book"],
  ["Pens", "Kalamu", "pcs", "Stationery", "kalamu,pen"],
  ["Pencils", "Penseli", "pcs", "Stationery", "penseli,pencil"],
  ["Rulers", "Rula", "pcs", "Stationery", "rula,ruler"],
  ["Erasers", "Raba", "pcs", "Stationery", "raba,eraser"],
  ["Chalk", "Chaki", "box", "Stationery", "chaki,chalk"],
  ["Printing paper", "Karatasi ya kuchapisha", "pcs", "Stationery", "karatasi ya kuchapisha"],
];

async function main() {
  const data = items.map(([name, nameSw, unit, category, aliases]) => ({
    name,
    nameSw,
    unit,
    category,
    aliases: aliases.split(",").map((alias) => alias.trim().toLowerCase()),
  }));

  const result = await prisma.catalogItem.createMany({ data, skipDuplicates: true });
  const total = await prisma.catalogItem.count();
  console.log(`Catalogue seed: inserted ${result.count}, total ${total}.`);
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
