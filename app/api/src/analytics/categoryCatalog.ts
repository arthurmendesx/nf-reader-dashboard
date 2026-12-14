import type { ProductSegment } from "../entities/Products/index.js";

// One category of the closed list, with the raw labels it already covers as examples.
export type CatalogCategory = {
  id: string;
  label: string;
  segment: ProductSegment;
  raw: readonly string[];
};

// No category of the list fits: the classifier and the mapper answer this instead of guessing.
export const NO_CATEGORY = "none";

// The closed list of categories the dashboard groups by (docs/category-taxonomy.md, approved by
// Arthur 2026-12-11). `raw` holds the classifier labels (`segment|category`) each category
// covers today: the draft map is built from it, and the mapper reads it as examples for new
// labels. A new category is an edit here, reviewed like code.
export const CATEGORY_CATALOG = [
  {
    id: "carnesEPeixes",
    label: "Carnes e peixes",
    segment: "alimentação",
    raw: ["alimentação|carnes", "alimentação|pescados"],
  },
  {
    id: "frios",
    label: "Frios",
    segment: "alimentação",
    raw: ["alimentação|frios"],
  },
  {
    id: "laticinios",
    label: "Laticínios",
    segment: "alimentação",
    raw: [
      "alimentação|queijos",
      "alimentação|iogurtes",
      "alimentação|margarinas",
      "alimentação|cremes de leite",
      "alimentação|bebidas lácteas",
      "bebidas|bebidas lácteas",
      "alimentação|leites condensados",
      "alimentação|manteigas",
      "alimentação|sobremesas lácteas",
    ],
  },
  {
    id: "leites",
    label: "Leites",
    segment: "alimentação",
    raw: ["alimentação|leites"],
  },
  {
    id: "leitesEmPo",
    label: "Leites em pó",
    segment: "alimentação",
    raw: ["alimentação|leites em pó"],
  },
  {
    id: "hortifruti",
    label: "Hortifrúti",
    segment: "alimentação",
    raw: ["alimentação|frutas", "alimentação|legumes", "alimentação|ovos"],
  },
  {
    id: "padaria",
    label: "Padaria",
    segment: "alimentação",
    raw: ["alimentação|pães", "alimentação|bolos", "alimentação|salgados"],
  },
  {
    id: "graosECereais",
    label: "Grãos e cereais",
    segment: "alimentação",
    raw: [
      "alimentação|arroz",
      "alimentação|feijões",
      "alimentação|milhos",
      "alimentação|aveias",
      "alimentação|cereais matinais",
      "alimentação|granolas",
    ],
  },
  {
    id: "massas",
    label: "Massas",
    segment: "alimentação",
    raw: ["alimentação|macarrões", "alimentação|massas"],
  },
  {
    id: "farinhasEMisturas",
    label: "Farinhas e ingredientes culinários",
    segment: "alimentação",
    raw: [
      "alimentação|farinhas",
      "alimentação|fermentos",
      "alimentação|farofas",
      "alimentação|amidos",
      "alimentação|misturas para bolos",
      "alimentação|cocos ralados",
      "alimentação|leites de coco",
      "alimentação|misturas para pão de queijo",
      "alimentação|essências",
    ],
  },
  {
    id: "acucaresEAdocantes",
    label: "Açúcares e adoçantes",
    segment: "alimentação",
    raw: ["alimentação|açúcares", "alimentação|adoçantes", "alimentação|méis"],
  },
  {
    id: "oleosEGorduras",
    label: "Óleos e gorduras",
    segment: "alimentação",
    raw: ["alimentação|óleos", "alimentação|banhas"],
  },
  {
    id: "temperosEMolhos",
    label: "Temperos e molhos",
    segment: "alimentação",
    raw: [
      "alimentação|molhos",
      "alimentação|temperos",
      "alimentação|vinagres",
      "alimentação|sais",
      "alimentação|caldos",
      "alimentação|conservas",
      "alimentação|azeitonas",
    ],
  },
  {
    id: "biscoitosESnacks",
    label: "Biscoitos e snacks",
    segment: "alimentação",
    raw: [
      "alimentação|biscoitos",
      "alimentação|salgadinhos",
      "alimentação|milhos para pipoca",
      "alimentação|castanhas",
      "alimentação|barras de proteína",
    ],
  },
  {
    id: "doces",
    label: "Doces e chocolates",
    segment: "alimentação",
    raw: [
      "alimentação|chocolates",
      "alimentação|balas",
      "alimentação|doces",
      "alimentação|sorvetes",
      "alimentação|chicletes",
      "alimentação|gelatinas",
      "alimentação|confeitos",
    ],
  },
  {
    id: "matinais",
    label: "Café, chá e achocolatados",
    segment: "alimentação",
    raw: [
      "alimentação|cafés",
      "bebidas|cafés",
      "alimentação|achocolatados",
      "alimentação|chás",
      "bebidas|chás",
      "alimentação|cacaus",
      "alimentação|ervas-mate",
    ],
  },
  {
    id: "congeladosEProntos",
    label: "Congelados e pratos prontos",
    segment: "alimentação",
    raw: [
      "alimentação|pratos prontos",
      "alimentação|batatas congeladas",
      "alimentação|polpas de frutas",
    ],
  },
  {
    id: "refrigerantes",
    label: "Refrigerantes",
    segment: "bebidas",
    raw: ["bebidas|refrigerantes"],
  },
  {
    id: "aguas",
    label: "Águas",
    segment: "bebidas",
    raw: ["bebidas|águas"],
  },
  {
    id: "sucosERefrescos",
    label: "Sucos e refrescos",
    segment: "bebidas",
    raw: [
      "bebidas|sucos",
      "bebidas|refrescos em pó",
      "bebidas|bebidas mistas",
      "alimentação|bebidas mistas",
    ],
  },
  {
    id: "energeticosEIsotonicos",
    label: "Energéticos e isotônicos",
    segment: "bebidas",
    raw: ["bebidas|energéticos", "bebidas|isotônicos"],
  },
  {
    id: "cervejas",
    label: "Cervejas",
    segment: "bebidas",
    raw: ["bebidas|cervejas"],
  },
  {
    id: "vinhos",
    label: "Vinhos",
    segment: "bebidas",
    raw: ["bebidas|vinhos"],
  },
  {
    id: "destilados",
    label: "Destilados e licores",
    segment: "bebidas",
    raw: ["bebidas|destilados", "bebidas|licores"],
  },
  {
    id: "papelHigienico",
    label: "Papel higiênico",
    segment: "higiene",
    raw: ["higiene|papéis higiênicos"],
  },
  {
    id: "sabonetes",
    label: "Sabonetes",
    segment: "higiene",
    raw: ["higiene|sabonetes", "higiene|sabões"],
  },
  {
    id: "higieneBucal",
    label: "Higiene bucal",
    segment: "higiene",
    raw: [
      "higiene|cremes dentais",
      "higiene|escovas de dentes",
      "higiene|fios dentais",
      "higiene|enxaguantes bucais",
      "higiene|fixadores de próteses dentárias",
    ],
  },
  {
    id: "desodorantes",
    label: "Desodorantes",
    segment: "higiene",
    raw: ["higiene|desodorantes"],
  },
  {
    id: "cabelos",
    label: "Cabelos",
    segment: "higiene",
    raw: [
      "higiene|xampus",
      "higiene|cremes para cabelo",
      "higiene|tinturas capilares",
      "higiene|escovas de cabelo",
      "higiene|pentes",
      "higiene|pranchas de cabelo",
    ],
  },
  {
    id: "barbear",
    label: "Barbear",
    segment: "higiene",
    raw: ["higiene|aparelhos de barbear", "higiene|espumas de barbear"],
  },
  {
    id: "absorventes",
    label: "Absorventes",
    segment: "higiene",
    raw: ["higiene|absorventes"],
  },
  {
    id: "algodoesEHastes",
    label: "Algodões e hastes",
    segment: "higiene",
    raw: ["higiene|hastes flexíveis", "higiene|algodões"],
  },
  {
    id: "cuidadosComAPele",
    label: "Cuidados com a pele",
    segment: "higiene",
    raw: [
      "higiene|hidratantes corporais",
      "higiene|talcos",
      "higiene|limpadores faciais",
      "higiene|protetores solares",
      "higiene|lixas para os pés",
    ],
  },
  {
    id: "maquiagemEUnhas",
    label: "Maquiagem e unhas",
    segment: "higiene",
    raw: [
      "higiene|esmaltes",
      "higiene|maquiagens",
      "higiene|removedores de esmalte",
      "higiene|máscaras para cílios",
      "higiene|cortadores de unha",
    ],
  },
  {
    id: "perfumaria",
    label: "Perfumaria e cosméticos",
    segment: "higiene",
    raw: [
      "higiene|cosméticos",
      "higiene|essências",
      "higiene|extratos cosméticos",
    ],
  },
  {
    id: "fraldasELencos",
    label: "Fraldas e lenços umedecidos",
    segment: "higiene",
    raw: ["higiene|lenços umedecidos", "higiene|fraldas"],
  },
  {
    id: "roupas",
    label: "Cuidado com roupas",
    segment: "limpeza",
    raw: ["limpeza|sabões", "limpeza|amaciante", "limpeza|alvejantes"],
  },
  {
    id: "louca",
    label: "Louça",
    segment: "limpeza",
    raw: ["limpeza|detergentes", "limpeza|esponjas"],
  },
  {
    id: "desinfeccao",
    label: "Desinfecção e banheiro",
    segment: "limpeza",
    raw: [
      "limpeza|desinfetantes",
      "limpeza|águas sanitárias",
      "limpeza|limpadores sanitários",
      "limpeza|álcoois",
    ],
  },
  {
    id: "multiuso",
    label: "Multiuso e superfícies",
    segment: "limpeza",
    raw: [
      "limpeza|limpadores multiuso",
      "limpeza|saponáceos",
      "limpeza|lustra-móveis",
      "limpeza|limpadores de alumínio",
      "limpeza|polidores de alumínio",
    ],
  },
  {
    id: "sacosDeLixo",
    label: "Sacos de lixo",
    segment: "limpeza",
    raw: ["limpeza|sacos para lixo", "limpeza|sacos de lixo"],
  },
  {
    id: "inseticidas",
    label: "Inseticidas",
    segment: "limpeza",
    raw: ["limpeza|inseticidas"],
  },
  {
    id: "odorizadores",
    label: "Odorizadores",
    segment: "limpeza",
    raw: ["limpeza|odorizadores de ambiente"],
  },
  {
    id: "papelToalha",
    label: "Papel toalha",
    segment: "limpeza",
    raw: ["limpeza|papéis toalha", "higiene|papéis toalha"],
  },
  {
    id: "utensiliosDeLimpeza",
    label: "Utensílios de limpeza",
    segment: "limpeza",
    raw: [
      "limpeza|flanelas",
      "limpeza|luvas",
      "limpeza|vassouras",
      "limpeza|rodos",
      "limpeza|panos multiuso",
      "limpeza|pás de lixo",
      "limpeza|removedores de pelos",
    ],
  },
  {
    id: "descartaveisECozinha",
    label: "Descartáveis e embalagens de cozinha",
    segment: "casa",
    raw: [
      "casa|sacolas",
      "casa|guardanapos",
      "casa|filtros de café",
      "casa|papéis alumínio",
      "casa|pratos descartáveis",
      "casa|copos descartáveis",
      "casa|papéis manteiga",
    ],
  },
  {
    id: "utilidadesDomesticas",
    label: "Utilidades domésticas",
    segment: "casa",
    raw: [
      "casa|pulverizadores",
      "casa|velas",
      "casa|prendedores",
      "casa|linhas de costura",
      "casa|chaleiras",
      "casa|panelas",
      "casa|tesouras",
      "casa|fósforos",
      "casa|carvões",
    ],
  },
  {
    id: "eletroEEletronicos",
    label: "Eletroportáteis e eletrônicos",
    segment: "casa",
    raw: [
      "casa|televisores",
      "casa|pilhas",
      "casa|celulares",
      "casa|monitores",
      "casa|fornos elétricos",
      "casa|churrasqueiras elétricas",
    ],
  },
  {
    id: "construcaoEEletrica",
    label: "Construção e elétrica",
    segment: "casa",
    raw: [
      "casa|materiais elétricos",
      "casa|lâmpadas",
      "casa|fitas adesivas",
      "casa|colas",
      "casa|tintas",
      "casa|conexões hidráulicas",
      "casa|interruptores",
      "casa|parafusos",
      "casa|rolos de pintura",
    ],
  },
  {
    id: "papelaria",
    label: "Papelaria e escritório",
    segment: "casa",
    raw: [
      "casa|materiais de escritório",
      "outros|materiais de escritório",
      "casa|canetas",
      "outros|livros",
    ],
  },
  {
    id: "decoracaoEJardim",
    label: "Decoração e jardim",
    segment: "casa",
    raw: ["casa|cortinas", "casa|plantas", "casa|móveis", "casa|sementes"],
  },
  {
    id: "brinquedos",
    label: "Brinquedos",
    segment: "casa",
    raw: ["casa|brinquedos", "outros|brinquedos"],
  },
  {
    id: "vestuario",
    label: "Vestuário e acessórios",
    segment: "outros",
    raw: [
      "outros|roupas",
      "casa|roupas",
      "outros|calçados",
      "casa|calçados",
      "outros|bijuterias",
    ],
  },
  {
    id: "combustiveis",
    label: "Combustíveis",
    segment: "outros",
    raw: ["outros|combustíveis"],
  },
  {
    id: "automotivo",
    label: "Automotivo",
    segment: "outros",
    raw: [
      "outros|fluidos automotivos",
      "outros|palhetas de para-brisa",
      "outros|filtros automotivos",
    ],
  },
  {
    id: "tabaco",
    label: "Tabaco",
    segment: "outros",
    raw: ["outros|cigarros"],
  },
  {
    id: "alimentacaoPet",
    label: "Alimentação pet",
    segment: "pet",
    raw: [
      "pet|rações para gatos",
      "pet|rações para cães",
      "pet|petiscos para cães",
    ],
  },
  {
    id: "higienePet",
    label: "Higiene pet",
    segment: "pet",
    raw: ["pet|tapetes higiênicos", "pet|areias sanitárias"],
  },
  {
    id: "saudePet",
    label: "Saúde pet",
    segment: "pet",
    raw: ["pet|medicamentos"],
  },
  {
    id: "medicamentos",
    label: "Medicamentos",
    segment: "saúde",
    raw: ["saúde|medicamentos"],
  },
  {
    id: "suplementos",
    label: "Suplementos",
    segment: "saúde",
    raw: [
      "saúde|suplementos alimentares",
      "alimentação|suplementos alimentares",
    ],
  },
  {
    id: "materiaisDeSaude",
    label: "Curativos e materiais",
    segment: "saúde",
    raw: [
      "saúde|curativos",
      "saúde|esparadrapos",
      "saúde|seringas",
      "saúde|sensores de glicose",
    ],
  },
] as const satisfies readonly CatalogCategory[];

export type CategoryId = (typeof CATEGORY_CATALOG)[number]["id"];

export const CATEGORY_IDS = CATEGORY_CATALOG.map(({ id }) => id);

// Raw labels that mean "the classifier did not know": they stay pending, never mapped.
export const UNMAPPABLE_RAW = [
  "casa|artigos diversos",
  "outros|artigos diversos",
];

// True when the label is one the list already places in another category, and never in the
// chosen one (e.g. a product picked as hair care with the label "detergentes"). It flags the
// product for review and corrects nothing: an ambiguous label ("esponjas", bath or dish) can
// be right in either category. The label alone is compared, so a homonym across segments
// ("colas": glue, not soda) also flags; the cost is one extra review, never a wrong change.
export const isLabelOfAnotherCategory = (categoryId: string, subcategory: string) => {
  const covering = CATEGORY_CATALOG.filter(({ raw }) =>
    raw.some((pair) => pair.split("|")[1] === subcategory),
  );

  return covering.length > 0 && !covering.some(({ id }) => id === categoryId);
};
