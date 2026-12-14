import { COLUMNS, type CatalogProduct } from "./config";

// One row per distinct product; a product the classifier was unsure about is highlighted.
export const ProductsTable = ({ products }: { products: CatalogProduct[] }) => (
  <table>
    <thead>
      <tr>
        {COLUMNS.map(({ label, isNumber }) => (
          <th key={label} className={isNumber ? "num" : ""}>
            {label}
          </th>
        ))}
      </tr>
    </thead>
    <tbody>
      {products.map((product) => (
        <tr
          key={`${product.cnpjRoot}#${product.code}`}
          className={product.needsReview ? "review" : ""}
        >
          {COLUMNS.map(({ label, value, isNumber }) => (
            <td key={label} className={isNumber ? "num" : ""}>
              {value(product)}
            </td>
          ))}
        </tr>
      ))}
    </tbody>
  </table>
);
