import Proto, { IProtoProps, IProtoState } from '../../proto';
import Photos from '../photos/photos';
import {
  IDiscountTier,
  IPriceDetail,
  PublicProductData,
  isDirectDiscountActive,
} from '@df/types/product';
import { IOrderProduct } from './Orders';
import { Fragment } from 'react/jsx-runtime';
import type { IMLString } from '@df/types/mlstring';

export const PROMOTION_LABEL: IMLString = {
  default: 'Promotion',
  ts: { ru: 'Акция', sr: 'Akcija' },
};

interface ProductCardProps extends IProtoProps {
  product: PublicProductData;
  onAddToBasket: (product: IOrderProduct) => void;
  onAskAboutProduct?: (product: PublicProductData) => void;
  showOnlyInStock: boolean;
}

interface ProductCardState extends IProtoState {
  variantSelected?: string;
}

export class ProductCard extends Proto<ProductCardProps, ProductCardState> {
  state: ProductCardState = {
    variantSelected:
      this.props.product.variants.filter((v) =>
        this.props.product.stockBalances.some(
          (s) =>
            (s.variantId
              ? s.variantId === v.id
              : s.variantLabel ===
                (typeof v.label === 'string' ? v.label : v.label.default)) &&
            s.physical_balance - s.reserved_balance > 0
        )
      )[0]?.id ?? this.props.product.variants[0]?.id,
  };
  static isAvailable(product: PublicProductData) {
    return product.variants.some((variant) =>
      product.stockBalances.some(
        (stock) =>
          (stock.variantId
            ? stock.variantId === variant.id
            : stock.variantLabel ===
              (typeof variant.label === 'string'
                ? variant.label
                : variant.label.default)) &&
          stock.physical_balance - stock.reserved_balance > 0
      )
    );
  }

  protected effectivePrice(p?: IPriceDetail) {
    return this.toCurrency(
      this.props.user?.entityType === 'LEGAL_ENTITY'
        ? (p?.legalEntityPrice ?? p?.individualPrice)
        : p?.individualPrice,
      false
    );
  }

  protected getDiscounts(p?: IPriceDetail): IDiscountTier[] {
    if (!p) return [];
    if (this.props.user?.entityType === 'LEGAL_ENTITY') {
      return p.legalDiscounts ?? [];
    } else {
      return p.individualDiscounts ?? [];
    }
  }

  protected getCompareAtPrice(p?: IPriceDetail) {
    if (this.props.user?.entityType === 'LEGAL_ENTITY') {
      return (
        p?.legalEntityCompareAtPrice ??
        (p?.legalEntityPrice == null ? p?.individualCompareAtPrice : undefined)
      );
    }
    return p?.individualCompareAtPrice;
  }

  changeCurrentVariant(newVariant: string) {
    this.setState({
      ...this.state,
      variantSelected: newVariant,
    });
  }

  render() {
    const { product, onAddToBasket } = this.props;
    const productName = this.toString(product.name);
    const tags = (product.tags ?? [])
      .map((tag) => this.toString(tag).trim())
      .filter(Boolean);

    return (
      <div className="product-card">
        {product.photos && product.photos.length > 0 && (
          <>
            <Photos
              className="product-media-button"
              editMode={false}
              defaultValue={product.photos}
            />
            <div
              className="product-photo-dots"
              aria-label={`${product.name} photos`}
            ></div>
          </>
        )}
        <div className="product-name-row">
          <div className="product-name">{productName}</div>
          {this.props.onAskAboutProduct && (
            <button
              type="button"
              className="product-question-button"
              aria-label={`${this.ML('Ask about')} ${productName}`}
              disabled={!this.props.currentLocation}
              onClick={() => this.props.onAskAboutProduct?.(product)}
            >
              💬
            </button>
          )}
        </div>
        {tags.length > 0 && (
          <ul className="product-tags">
            {tags.map((tag, index) => (
              <li key={`${tag}-${index}`} className="product-tag">
                {tag}
              </li>
            ))}
          </ul>
        )}
        <div
          className="product-desc"
          dangerouslySetInnerHTML={{
            __html: this.toString(product.description),
          }}
        ></div>

        {product.variants.length > 0 && (
          <ul className="product-price-variations">
            {product.variants.map((variant) => {
              const lPrice = variant.locationPrices.find(
                (l) => l.locationId === this.props.currentLocation
              );
              const variantStocks = product.stockBalances.find(
                (s) =>
                  s.variantId === variant.id ||
                  (!s.variantId &&
                    s.variantLabel ===
                      (typeof variant.label === 'string'
                        ? variant.label
                        : variant.label.default))
              );
              const directCompareAtPrice = this.getCompareAtPrice(lPrice);
              const currentPrice =
                this.props.user?.entityType === 'LEGAL_ENTITY'
                  ? (lPrice?.legalEntityPrice ?? lPrice?.individualPrice ?? 0)
                  : (lPrice?.individualPrice ?? 0);
              const directDiscountActive = isDirectDiscountActive(
                currentPrice,
                directCompareAtPrice,
                lPrice?.discountEndsAt
              );
              return !this.props.showOnlyInStock ||
                (variantStocks &&
                  variantStocks.physical_balance -
                    variantStocks.reserved_balance >
                    0) ? (
                <li key={variant.id} className="product-price-variation-row">
                  <span
                    className={`product-price-variation-button ${variant.id === this.state.variantSelected ? 'is-active' : ''}`}
                    onClick={() =>
                      this.changeCurrentVariant.call(this, variant.id!)
                    }
                  >
                    <span className="product-price-variation-label-group">
                      <span className="product-price-variation-label">
                        {this.toString(variant.label)}
                      </span>
                      <span className="product-price-variation-weight">
                        {`${variant.weight} ${variant.weightUnit}`}
                      </span>
                      <span className="product-available">
                        {this.props.showOnlyInStock ||
                        (variantStocks?.physical_balance ?? 0) -
                          (variantStocks?.reserved_balance ?? 0) >
                          0
                          ? `(${this.ML('available')}: ${(variantStocks?.physical_balance ?? 0) - (variantStocks?.reserved_balance ?? 0)})`
                          : null}
                      </span>
                      {!directDiscountActive &&
                      this.getDiscounts(lPrice).length > 0 ? (
                        <ul className="product-discounts">
                          {this.getDiscounts(lPrice).map((dt) => (
                            <li
                              key={dt.threshold}
                              className="product-discount-tier"
                            >
                              <strong>
                                {dt.threshold}+ → {dt.discount}%
                              </strong>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <></>
                      )}
                    </span>
                    <strong className="product-price-variation-value">
                      {this.effectivePrice(lPrice)}
                    </strong>
                    {directDiscountActive && directCompareAtPrice != null && (
                      <span className="product-direct-promotion">
                        <del>
                          {this.toCurrency(directCompareAtPrice, false)}
                        </del>
                        <span className="promotion-badge">
                          {`-${Math.round((1 - currentPrice / directCompareAtPrice) * 100)}%`}{' '}
                          {this.ML(PROMOTION_LABEL)}
                        </span>
                      </span>
                    )}
                    {variant.id === this.state.variantSelected ? (
                      <button
                        className="add-btn"
                        onClick={() =>
                          onAddToBasket({
                            productId: product.id!,
                            variantId: variant.id,
                            quantity: 1,
                            variantLabel:
                              typeof variant.label === 'string'
                                ? variant.label
                                : variant.label.default,
                          })
                        }
                      >
                        →🛒
                      </button>
                    ) : (
                      <></>
                    )}
                  </span>
                </li>
              ) : (
                <Fragment key={variant.id}></Fragment>
              );
            })}
          </ul>
        )}
      </div>
    );
  }
}
