export type AmazonSellerLine = {
  id: string
  sku: string
  name: string
  sold: number
  refunded: number
  netQty: number
  averagePrice: number
  turnover: number
  netProceeds: number
}

export const AMAZON_SELLER_LINES: AmazonSellerLine[] = [
  { id: "B0HLWKL8DN", sku: "PV-6204-TPJL", name: "Aachener Mandel Spekulatius Knuspriges Traditionsgebäck mit gehobelten Mandeln Vorratspack (2x200g, Gesamt 400g) von Kockartz", sold: 51, refunded: 0, netQty: 51, averagePrice: 21.83, turnover: 1113.48, netProceeds: 874.36 },
  { id: "B0HN5F1H2M", sku: "9J-DYQ2-ZQKD", name: "Aachener Printen Delikatess-Premium-Geschenkset aus Holz – 3 x 200 g (600 g)", sold: 30, refunded: 0, netQty: 30, averagePrice: 35.66, turnover: 1069.79, netProceeds: 857.71 },
  { id: "B0HKDB7CWW", sku: "MOSS-KRAEUTER-3X200G", name: "Aachener Kräuter-Printen | Rezept Aachener Würziger Geschmack", sold: 80, refunded: 1, netQty: 79, averagePrice: 13.96, turnover: 1118.34, netProceeds: 854.67 },
  { id: "B0HDLTDBZB", sku: "3Z-AZA9-M9GZ", name: "Aachener Kräuterprinten – Lebkuchen 3 x 200 g (600 g), Kockartz", sold: 44, refunded: 0, netQty: 44, averagePrice: 21.01, turnover: 924.39, netProceeds: 661.40 },
  { id: "B0HM7DWD34", sku: "KRAEUTERPRINTEN-2X200G", name: "Aachener Printen – 2er Pack – Traditionelles Gewürzgebäck aus Aachen (Kräuterprinten)", sold: 46, refunded: 0, netQty: 46, averagePrice: 17.65, turnover: 811.93, netProceeds: 579.62 },
  { id: "B0HKZZ1Y2P", sku: "DG-KMM4-UMRG", name: "Aachener Printen Mix Set (4x200g, 800g) | Schoko, Kräuter, Cranberry, Honig", sold: 17, refunded: 0, netQty: 17, averagePrice: 39.18, turnover: 666.00, netProceeds: 489.99 },
  { id: "B0HJNT2R8K", sku: "1T-PWBA-V9EA", name: "Schokoprinten – Aachener Printen 2 x 200 g (400 g) Kockartz | Traditionelles Rezept Nach Aachener Tradition Würziger Geschmack", sold: 28, refunded: 0, netQty: 28, averagePrice: 21.39, turnover: 599.00, netProceeds: 459.82 },
  { id: "B0HN55P44S", sku: "TE-ECRA-JNP7", name: "Aachener Printen Geschenkbox aus Holz – 2 x 200 g (400 g) | Traditionelle Aachener Printen in dekorativer Holzbox", sold: 20, refunded: 0, netQty: 20, averagePrice: 26.87, turnover: 537.32, netProceeds: 381.02 },
  { id: "B0HRG2S1CW", sku: "KOCK-WEIHNACHTEN-2", name: "Aachener Printen Weihnachtsgeschenkbox aus Holz – Kräuterprinten & Schokoprinten – Kockartz", sold: 23, refunded: 0, netQty: 23, averagePrice: 21.54, turnover: 495.44, netProceeds: 361.22 },
  { id: "B0HN5J1FQ9", sku: "WY-U36B-FTCU", name: "Aachener Printen Delikatess-Premium-Geschenkset aus Holz – 4 x 200 g (800 g)", sold: 7, refunded: 0, netQty: 7, averagePrice: 45.30, turnover: 317.10, netProceeds: 238.86 },
  { id: "B0HKDBW6Y6", sku: "MOSS-KM-3X200", name: "Kräuter-Mandel Möppchen – Aachener Printen, 3 x 200 g (600 g) | Traditionelles Familienrezept", sold: 9, refunded: 0, netQty: 9, averagePrice: 33.26, turnover: 299.37, netProceeds: 222.00 },
  { id: "B0HS1CLQW5", sku: "3J-029C-XBG2", name: "Aachener Printen-Set, 2 Sorten, Printen und Mandel-Möppchen, 2 x 200 g | Traditionelles Familienrezept", sold: 9, refunded: 0, netQty: 9, averagePrice: 24.30, turnover: 218.68, netProceeds: 165.92 },
  { id: "B0HM79CYQM", sku: "PRINZESS-PRINTEN-2X200G", name: "Aachener Printen – 2er Pack – Traditionelles Gewürzgebäck aus Aachen (Prinzess Printen)", sold: 10, refunded: 0, netQty: 10, averagePrice: 18.89, turnover: 188.85, netProceeds: 143.68 },
  { id: "B0HLWN8KYR", sku: "9Z-LGE4-YG4W", name: "Aachener Saftprinten Weiß Feines Gewürzgebäck umhüllt von cremiger weißer Schokolade Vorratspack (2x200g, Gesamt 400g) von Kockartz", sold: 9, refunded: 0, netQty: 9, averagePrice: 19.54, turnover: 175.86, netProceeds: 140.16 },
  { id: "B0HLWK5VX7", sku: "IJ-RG5T-PX0Z", name: "Aachener Saftprinten Mandelmilch Saftiges Gebäck mit knackigen Mandelstiften und Vollmilchschokolade Vorratspack von Kockartz", sold: 11, refunded: 0, netQty: 11, averagePrice: 16.33, turnover: 179.59, netProceeds: 135.98 },
  { id: "B0HJNQL5BF", sku: "4K-430G-TL2J", name: "Aachener Spezialität Spekulatius – Gewürzspekulatius 2 x 200 g (400 g) Kockartz", sold: 8, refunded: 0, netQty: 8, averagePrice: 22.17, turnover: 177.32, netProceeds: 128.10 },
  { id: "B0HKZVFLT4", sku: "U4-QJ1G-IQSX", name: "Aachener Kräuterprinten Vorratspack (4x200g, Gesamt 800g) – Klassisches Gewürzgebäck im Set", sold: 6, refunded: 0, netQty: 6, averagePrice: 27.34, turnover: 164.04, netProceeds: 119.63 },
  { id: "B0HJNZBG39", sku: "OH-H2K2-DN3N", name: "Saftprinten Nuss Herb – Aachener Printen 2 x 200 g (400 g) Kockartz | Traditionelles Rezept Nach Aachener Tradition Würziger Geschmack", sold: 7, refunded: 0, netQty: 7, averagePrice: 25.00, turnover: 174.98, netProceeds: 116.77 },
  { id: "B0HL14FQWL", sku: "AX-0MG6-FXP7", name: "Aachener Dinkel-Cranberry Printen Vorratspack (4x200g, Gesamt 800g) – Fruchtiges Vollkorngebäck im Set", sold: 4, refunded: 0, netQty: 4, averagePrice: 29.89, turnover: 119.57, netProceeds: 95.06 },
  { id: "B0HL17CPGH", sku: "LA-0EOR-KSDH", name: "Aachener Printenmischung Vorratspack 6 Sorten Mini-Printen im Set", sold: 6, refunded: 0, netQty: 6, averagePrice: 20.85, turnover: 125.11, netProceeds: 90.38 },
  { id: "B0HMRVBVQ9", sku: "Delikatessmischung", name: "Aachener Printen – 2er Pack – Traditionelles Gewürzgebäck aus Aachen (Mischung)", sold: 6, refunded: 0, netQty: 6, averagePrice: 18.84, turnover: 113.01, netProceeds: 90.24 },
  { id: "B0HMRQ23FF", sku: "SCHOKONUSSPRINTEN", name: "Aachener Printen – 2er Pack – Traditionelles Gewürzgebäck aus Aachen (Schokonuss)", sold: 5, refunded: 0, netQty: 5, averagePrice: 21.45, turnover: 107.24, netProceeds: 86.25 },
  { id: "B0HKD4YVLB", sku: "HEID-PRINZ-3X200", name: "Prinzess Printen, 3 × 200 g (600 g) | Würzige Aachener Prinzen Printen", sold: 5, refunded: 0, netQty: 5, averagePrice: 23.74, turnover: 118.69, netProceeds: 83.03 },
  { id: "B0HLWK182T", sku: "DI-OBIJ-0YOL", name: "Aachener Saftprinten Herb Intensiv-würziges Traditionsgebäck mit herber dunkler Schokolade Vorratspack (3x200g, Gesamt 600g) von Kockartz", sold: 4, refunded: 0, netQty: 4, averagePrice: 26.50, turnover: 106.00, netProceeds: 76.38 },
  { id: "B0HMRP2R71", sku: "Mandelprinten", name: "Aachener Printen – 2er Pack – Traditionelles Gewürzgebäck aus Aachen (Mandel)", sold: 4, refunded: 0, netQty: 4, averagePrice: 24.02, turnover: 96.06, netProceeds: 73.87 },
  { id: "B0HKD8BYPR", sku: "51-ECLD-9IEW", name: "Aachener Spezialitäten Mix (800g) – 4 Sorten Printen & Spekulatius im Set (4 x 200g) – Schoko, Saftprinten Nuss, Gewürz. Kockartz", sold: 5, refunded: 1, netQty: 4, averagePrice: 40.11, turnover: 168.44, netProceeds: 61.25 },
  { id: "B0HMRH856N", sku: "HONIGPRINTEN", name: "Aachener Printen – 2er Pack – Traditionelles Gewürzgebäck aus Aachen (Honig)", sold: 3, refunded: 0, netQty: 3, averagePrice: 24.75, turnover: 74.26, netProceeds: 61.01 },
  { id: "B0HMRL1SDL", sku: "Whisky Printen", name: "Aachener Printen – 2er Pack – Traditionelles Gewürzgebäck aus Aachen (Whisky)", sold: 4, refunded: 0, netQty: 4, averagePrice: 18.36, turnover: 73.43, netProceeds: 56.88 },
  { id: "B0HMRL2Q37", sku: "Champagner Printen", name: "Aachener Printen – 2er Pack – Traditionelles Gewürzgebäck aus Aachen (Champagner)", sold: 4, refunded: 0, netQty: 4, averagePrice: 17.40, turnover: 69.70, netProceeds: 56.81 },
  { id: "B0HL124XML", sku: "4A-IMJU-VTCT", name: "Aachener Schoko-Nuss Printen Vorratspack Feines Gebäck mit Nüssen Weiß", sold: 4, refunded: 0, netQty: 4, averagePrice: 18.48, turnover: 73.91, netProceeds: 52.53 },
  { id: "B0HMRTBYNP", sku: "Mandel Nougat Printen", name: "Aachener Printen – 2er Pack – Traditionelles Gewürzgebäck aus Aachen (Mandel, Nougat)", sold: 3, refunded: 0, netQty: 3, averagePrice: 22.22, turnover: 66.67, netProceeds: 49.87 },
  { id: "B0HMRTJFCY", sku: "Walnuss Marzipan Printen", name: "Aachener Printen – 2er Pack – Traditionelles Gewürzgebäck aus Aachen (Walnuss, Marzipan)", sold: 3, refunded: 0, netQty: 3, averagePrice: 21.51, turnover: 64.52, netProceeds: 47.69 },
  { id: "B0HMRNYGPS", sku: "Amaretto Printen", name: "Aachener Printen – 2er Pack – Traditionelles Gewürzgebäck aus Aachen (Amaretto)", sold: 3, refunded: 0, netQty: 3, averagePrice: 19.30, turnover: 57.89, netProceeds: 47.53 },
  { id: "B0HLWJPRGD", sku: "H5-WVXQ-DB34", name: "Aachener Saftprinten Milch – Zartes Honiggebäck überzogen mit klassischer Vollmilchschokolade, 2er-Pack (2 × 200 g) von Kockartz", sold: 3, refunded: 0, netQty: 3, averagePrice: 22.34, turnover: 67.01, netProceeds: 44.95 },
  { id: "B0HM7KSYW7", sku: "DINKELPRINTEN-CRANBERRIES-2X200G", name: "Aachener Printen – 2er Pack – Traditionelles Gewürzgebäck aus Aachen (Dinkelprinten mit Cranberries)", sold: 4, refunded: 0, netQty: 4, averagePrice: 16.99, turnover: 67.95, netProceeds: 35.27 },
  { id: "B0HSQMG61J", sku: "Z1-U5RJ-322L", name: "Aachener Printen Geschenkbox Holzbox – Kräuter-Printen 1 x 200 g | Traditionelles Rezept Nach Aachener Tradition Würziger Geschmack", sold: 2, refunded: 0, netQty: 2, averagePrice: 23.05, turnover: 46.10, netProceeds: 32.41 },
  { id: "B0HSQDRM7S", sku: "CR-A7US-4H37", name: "Aachener Printen Weihnachtsbox aus Papierkarton – Mandel-Möppchen 400 g | Traditionelles Rezept Nach Aachener Tradition Würziger Geschmack", sold: 2, refunded: 0, netQty: 2, averagePrice: 26.03, turnover: 52.06, netProceeds: 29.17 },
  { id: "B0HLWHTP5D", sku: "1P-EHJX-6L28", name: "Aachener Schokonussprinten Softes Premium-Gebäck reichhaltig verziert mit Haselnüssen Vorratspack (3x200g, Gesamt 600g) von Kockartz", sold: 1, refunded: 0, netQty: 1, averagePrice: 31.25, turnover: 31.25, netProceeds: 21.97 },
  { id: "B0HMRH7KGD", sku: "Printen Raffaell Art", name: "Aachener Printen – 2er Pack – Traditionelles Gewürzgebäck aus Aachen (Raffaello)", sold: 1, refunded: 0, netQty: 1, averagePrice: 22.47, turnover: 22.47, netProceeds: 16.08 },
  { id: "B0HMRMBBZ3", sku: "Italienische Weinacht", name: "Aachener Printen – 2er Pack – Traditionelles Gewürzgebäck aus Aachen (Italienische)", sold: 1, refunded: 0, netQty: 1, averagePrice: 18.05, turnover: 18.05, netProceeds: 14.66 },
  { id: "B0HS1D2GDW", sku: "Heid-CRANBERRY-SET-2X200", name: "Aachener Printen Dinkel Cranberry-Printen-Set, 2 x 200 g | Traditionelles Rezept Nach Aachener Tradition Würziger Geschmack", sold: 1, refunded: 0, netQty: 1, averagePrice: 23.00, turnover: 23.00, netProceeds: 14.15 },
  { id: "B0HMRKKHFL", sku: "Amarena Printen", name: "Aachener Printen – 2er Pack – Traditionelles Gewürzgebäck aus Aachen (Amarena)", sold: 1, refunded: 0, netQty: 1, averagePrice: 19.30, turnover: 19.30, netProceeds: 13.56 },
  { id: "B0HS1J146H", sku: "FJ-F8VD-BDT1", name: "Aachener Printen Set Kockartz, 3 Sorten, 3 x 200 g | Traditionelles Rezept Nach Aachener Tradition Würziger Geschmack", sold: 1, refunded: 0, netQty: 1, averagePrice: 31.20, turnover: 31.20, netProceeds: 4.41 },
  { id: "B0HLWGF6J5", sku: "NS-6LN5-U4HJ", name: "Aachener Saftprinten Konfekt Premium Schoko-Mischung feines Gewürzgebäck Vorratspack von Kockartz", sold: 1, refunded: 0, netQty: 1, averagePrice: 11.68, turnover: 11.68, netProceeds: 1.21 },
]

export const AMAZON_SELLER_REPORT = {
  turnover: 11056.05,
  netSales: 11032.26,
  netProceeds: 7935.59,
  averagePrice: 22.33,
  sold: 496,
  refunded: 2,
  netUnits: 494,
  sellingFees: 2194.19,
  ads: 901.63,
  returnFees: 0.85,
}
