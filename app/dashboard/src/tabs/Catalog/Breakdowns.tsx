import { Bars } from "../../components";

import { NO_CATEGORY, type Catalog } from "./config";

const TOP_CATEGORIES = 15;

const toBars = (rows: { name: string | null; products: number }[], total: number) =>
  rows.map(
    ({ name, products }) => [name ?? NO_CATEGORY, { count: products, total }] as [
      string,
      { count: number; total: number },
    ],
  );

// Without a category: how the found products spread over segments and categories. With one:
// its subcategories, the finer label the classifier gave.
export const Breakdowns = ({ data, category }: { data: Catalog; category: string | null }) => {
  const total = data.picked.products;

  if (category)
    return (
      <section className="panel">
        <h3>Subcategorias de {category}</h3>
        <Bars
          rows={toBars(
            data.bySubcategory.map(({ subcategory, products }) => ({ name: subcategory, products })),
            total,
          )}
        />
      </section>
    );

  return (
    <section className="panel">
      <h3>Por segmento</h3>
      <Bars
        rows={toBars(
          data.bySegment.map(({ segment, products }) => ({ name: segment, products })),
          total,
        )}
      />
      <h3>Categorias com mais produtos</h3>
      <Bars
        rows={toBars(
          data.byCategory
            .slice(0, TOP_CATEGORIES)
            .map(({ label, products }) => ({ name: label, products })),
          total,
        )}
      />
    </section>
  );
};
