import Proto, { IProtoProps, IProtoState } from '../../proto';
import { MLSTRING_FIELDS } from '../../types/gql';
import { PublicProductData } from '@df/types/product';
import { ProductCard } from './ProductCard';
import { IOrderProduct } from './Orders';
import { Fragment } from 'react/jsx-runtime';
import { Toggle } from '../toggle/toggle';
import { IChapter } from '@df/types/chapter';
import { ITag } from '@df/types/tag';

export const NESTED_PRODUCT_FIELDS = `
  # 1. Вариации товара (например: разные объемы или веса)
  variants {
    id
    sku
    label ${MLSTRING_FIELDS}
    isWeightBased
    weight
    weightUnit
    
    # Цены и скидки только для текущей локации пользователя!
    locationPrices {
      locationId
      individualPrice
      legalEntityPrice
      individualDiscounts # Вернет JSON [{ threshold: 10, discount: 5 }]
      isAvailable
    }
  }
  # 2. Опциональные компоненты (Топпинги / Модификаторы)
  modifierGroups {
    id
    isRequired
    minSelect
    maxSelect
    title ${MLSTRING_FIELDS}
    modifiers {
      id
      name ${MLSTRING_FIELDS}
      # Цена топпинга на данной точке
      locationPrices {
        individualPrice
        isAvailable
      }
    }
  }
  # 3. Если это комбо-набор — запрашиваем состав
  comboItems {
    id
    quantity
    sourceProduct {
      id
      name ${MLSTRING_FIELDS}
    }
  }
`;

export const SLIM_PRODUCT_FIELDS = `
  id
  productionHours
  name ${MLSTRING_FIELDS}
  description ${MLSTRING_FIELDS}
  ${NESTED_PRODUCT_FIELDS}
`;

export const PUBLIC_PRODUCT_FIELDS = `
  id
  productionHours
  name ${MLSTRING_FIELDS}
  description ${MLSTRING_FIELDS}
  photos
  tags
  chapters
  priority
  standardDose
  units ${MLSTRING_FIELDS}
  ${NESTED_PRODUCT_FIELDS}
`;

export const ALL_PRODUCT_FIELDS = `
  id
  productionHours
  batchPrefix
  name ${MLSTRING_FIELDS}
  description ${MLSTRING_FIELDS}
  photos
  tags
  caloriesKcal
  fatGrams
  proteinGrams
  carbohydratesGrams
  sugarsGrams
  fiberGrams
  saltGrams
  chapters
  priority
  standardDose
  units
  chapters
  isPublic
  priority
  ${NESTED_PRODUCT_FIELDS}
  createdAt
  updatedAt
`;

interface ProductsProps extends IProtoProps {
  onAddToBasket: (product: IOrderProduct) => void;
  onAskAboutProduct?: (product: PublicProductData) => void;
  onLegalEntityCtaClick: () => void;
  products: PublicProductData[];
  chapters: IChapter[];
}

interface ProductsState extends IProtoState {
  showOnlyInStock?: boolean;
  selectedTags: string[];
  searchQuery: string;
}

const getTagKey = (tag: ITag) =>
  (typeof tag === 'string' ? tag : tag.default).trim();

class Products extends Proto<ProductsProps, ProductsState> {
  state: ProductsState = {
    showOnlyInStock: false,
    selectedTags: [],
    searchQuery: '',
  };

  private handleAddClick = (product: IOrderProduct) => {
    this.props.onAddToBasket(product);
  };

  private toggleTag = (tag: string) => {
    this.setState((prevState) => ({
      selectedTags: prevState.selectedTags.includes(tag)
        ? prevState.selectedTags.filter((selectedTag) => selectedTag !== tag)
        : [...prevState.selectedTags, tag],
    }));
  };

  private resetFilters = () => {
    this.setState({
      showOnlyInStock: false,
      selectedTags: [],
      searchQuery: '',
    });
  };

  render() {
    const chapters = [...this.props.chapters].sort(
      (a, b) => a.sortOrder - b.sortOrder
    );
    const products = this.props.products;
    const availableTags = new Map<string, string>();
    products.forEach((product) => {
      product.tags?.forEach((tag) => {
        const key = getTagKey(tag);
        const label = this.toString(tag).trim();
        if (key && label && !availableTags.has(key)) {
          availableTags.set(key, label);
        }
      });
    });
    const tagFilters = [...availableTags.entries()]
      .map(([key, label]) => ({ key, label }))
      .sort((a, b) => a.label.localeCompare(b.label, this.getLanguage()));
    const hasActiveFilters =
      Boolean(this.state.showOnlyInStock) ||
      this.state.selectedTags.length > 0 ||
      this.state.searchQuery.length > 0;

    return (
      <div id="products" className="products-section">
        <div className="section-inner">
          <p className="section-label">{this.ML('Our Menu').toString()}</p>
          <h2 className="section-title">
            {this.ML('Fresh Every Day').toString()}
          </h2>
          <p className="section-desc">
            {this.ML(
              'Everything is made in small batches from the finest ingredients'
            ).toString()}
          </p>
          <p className="section-desc">
            {this.ML(
              'If only items that are in stock are ordered, the order will be delivered within 2 hours'
            ).toString()}
          </p>
          {this.props.user?.entityType === 'LEGAL_ENTITY' ? (
            <div className="products-legal-entity-banner">
              {this.ML(
                'You are logged in as a legal entity and we guarantee you have the best prices.'
              ).toString()}
              {'\n '}
              <a
                href={`tel:${'062 1478 438'.replace(/\s+/g, '')}`}
                className="products-legal-entity-banner-link"
              >
                {this.ML('Call us to get an even bigger discount').toString()}
              </a>
            </div>
          ) : null}

          <div className="products-search-toolbar">
            <Toggle
              checked={this.state.showOnlyInStock ?? false}
              onChange={(checked) =>
                this.setState({ showOnlyInStock: checked })
              }
            />
            <input
              placeholder={this.ML('Search products...').toString()}
              className="products-search-input"
              value={this.state.searchQuery}
              onChange={(event) =>
                this.setState({ searchQuery: event.target.value })
              }
              name="products-search-input"
              autoComplete="off"
            />
            <button
              type="button"
              className="products-reset-filters"
              onClick={this.resetFilters}
              disabled={!hasActiveFilters}
            >
              <span className="products-reset-icon" aria-hidden="true">
                ↻
              </span>
              {this.ML('Reset filters')}
            </button>
          </div>
          {tagFilters.length > 0 && (
            <ul className="product-tags products-tag-filters">
              {tagFilters.map(({ key, label }) => {
                const isSelected = this.state.selectedTags.includes(key);
                return (
                  <li key={key}>
                    <button
                      type="button"
                      className={`product-tag product-tag-filter ${isSelected ? 'is-selected' : ''}`}
                      aria-pressed={isSelected}
                      onClick={() => this.toggleTag(key)}
                    >
                      {label}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}

          {[...chapters, null].map((chapter, chapterId) => {
            let items =
              chapter === null
                ? products.filter((p) => !p.chapters || p.chapters.length === 0)
                : products.filter((p) => p.chapters?.includes(chapter.id));
            if (this.state.selectedTags.length > 0) {
              items = items.filter((product) =>
                product.tags?.some((tag) =>
                  this.state.selectedTags.includes(getTagKey(tag))
                )
              );
            }
            if (this.state.searchQuery) {
              const searchTerm = this.state.searchQuery.toLowerCase();
              items = items.filter((product) =>
                JSON.stringify(product).toLowerCase().includes(searchTerm)
              );
            }
            return (
              <div key={chapterId} className="products-chapter">
                <h3 className="products-chapter-title">
                  {chapter
                    ? this.toString(chapter.name)
                    : this.ML('Others')}
                </h3>
                {items.length > 0 ? (
                  <div className="products-grid">
                    {items.map((product) =>
                      !this.state.showOnlyInStock ||
                      ProductCard.isAvailable(product) ? (
                        <ProductCard
                          user={this.props.user}
                          key={product.id}
                          product={product}
                          companyInfo={this.props.companyInfo} // Передаем пропсы для Proto
                          currentLocation={this.props.currentLocation}
                          onAddToBasket={this.handleAddClick}
                          onAskAboutProduct={this.props.onAskAboutProduct}
                          showOnlyInStock={this.state.showOnlyInStock ?? false}
                        />
                      ) : (
                        <Fragment key={product.id}></Fragment>
                      )
                    )}
                  </div>
                ) : (
                  <p className="products-chapter-empty">Coming soon…</p>
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  }
}

export default Products;
