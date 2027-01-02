import './productVariantEditor.css';
import { Component } from 'react';
import { IDiscountTier, IPriceDetail, IProductVariant } from '@df/types/product';
import MLStringEditor from '../mlstring/mlstring';
import { ILocation } from '@df/types/company';
import type { IMLString } from '@df/types/mlstring';
import { MLString } from '../../mlstring';
import { I18nContext, type I18nContextValue } from '../../i18n/I18nContext';

const PROMOTION_COPY = {
  compareAtPrice: {
    default: 'Old price (before discount)',
    ts: { ru: 'Старая цена (до скидки)', sr: 'Stara cena (pre popusta)' },
  },
  legalCompareAtPrice: {
    default: 'Old legal entity price',
    ts: { ru: 'Старая цена для юрлиц', sr: 'Stara cena za pravna lica' },
  },
  discountEndsAt: {
    default: 'Promotion ends at',
    ts: { ru: 'Акция действует до', sr: 'Akcija traje do' },
  },
  compareAtHint: {
    default:
      'When an old price is active, quantity discounts for that customer type are disabled.',
    ts: {
      ru: 'При активной старой цене скидки от количества для этого типа покупателя отключаются.',
      sr: 'Kada je stara cena aktivna, količinski popusti za tu vrstu kupca su isključeni.',
    },
  },
  compareAtError: {
    default: 'Old price must be greater than the current price.',
    ts: {
      ru: 'Старая цена должна быть строго больше текущей.',
      sr: 'Stara cena mora biti veća od trenutne.',
    },
  },
} satisfies Record<string, IMLString>;

interface IProductVariantEditorProps {
  variant: IProductVariant;
  locations: ILocation[];
  onChange: (variant: IProductVariant) => void;
  onRemove: () => void;
}

export default class ProductVariantEditor extends Component<IProductVariantEditorProps> {
  static contextType = I18nContext;
  declare context: I18nContextValue | null;

  private text = (value: IMLString) =>
    new MLString(value).toString(this.context?.language);

  private formatDateTimeLocal(value?: Date | string | null) {
    if (!value) return '';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    return new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
      .toISOString()
      .slice(0, 16);
  }

  private update = (field: keyof IProductVariant, value: any) => {
    this.props.onChange({ ...this.props.variant, [field]: value });
  };

  private updatePrice = (
    locationId: string,
    updates: Partial<IPriceDetail>
  ) => {
    const locationPrices = this.props.variant.locationPrices ?? [];
    const hasLocationPrice = locationPrices.some(
      (locationPrice) => locationPrice.locationId === locationId
    );
    const newPrice = hasLocationPrice
      ? locationPrices.map((locationPrice) =>
          locationPrice.locationId === locationId
            ? { ...locationPrice, ...updates }
            : locationPrice
        )
      : [...locationPrices, { locationId, individualPrice: 0, ...updates }];
    this.props.onChange({
      ...this.props.variant,
      locationPrices: newPrice,
    });
  };

  private updateDiscountTier = (
    locationId: string,
    customerType: 'individual' | 'legal',
    tierIndex: number,
    updates: Partial<IDiscountTier>
  ) => {
    const locationPrice = this.props.variant.locationPrices?.find(
      (price) => price.locationId === locationId
    );
    const discounts =
      customerType === 'individual'
        ? (locationPrice?.individualDiscounts ?? [])
        : (locationPrice?.legalDiscounts ?? []);
    const updatedDiscounts = discounts.map((tier, index) =>
      index === tierIndex ? { ...tier, ...updates } : tier
    );

    this.updatePrice(
      locationId,
      customerType === 'individual'
        ? { individualDiscounts: updatedDiscounts }
        : { legalDiscounts: updatedDiscounts }
    );
  };

  private addDiscountTier = (
    locationId: string,
    customerType: 'individual' | 'legal'
  ) => {
    const locationPrice = this.props.variant.locationPrices?.find(
      (price) => price.locationId === locationId
    );
    const discounts =
      customerType === 'individual'
        ? (locationPrice?.individualDiscounts ?? [])
        : (locationPrice?.legalDiscounts ?? []);
    const nextThreshold =
      discounts.reduce((max, tier) => Math.max(max, tier.threshold), 1) + 1;
    const newDiscounts = [
      ...discounts,
      { threshold: nextThreshold, discount: 0 },
    ];

    this.updatePrice(
      locationId,
      customerType === 'individual'
        ? { individualDiscounts: newDiscounts }
        : { legalDiscounts: newDiscounts }
    );
  };

  private removeDiscountTier = (
    locationId: string,
    customerType: 'individual' | 'legal',
    tierIndex: number
  ) => {
    const locationPrice = this.props.variant.locationPrices?.find(
      (price) => price.locationId === locationId
    );
    const discounts =
      customerType === 'individual'
        ? (locationPrice?.individualDiscounts ?? [])
        : (locationPrice?.legalDiscounts ?? []);
    const newDiscounts = discounts.filter((_, index) => index !== tierIndex);

    this.updatePrice(
      locationId,
      customerType === 'individual'
        ? { individualDiscounts: newDiscounts }
        : { legalDiscounts: newDiscounts }
    );
  };

  private renderDiscountEditor(
    locationId: string,
    customerType: 'individual' | 'legal',
    title: string,
    discounts: IDiscountTier[]
  ) {
    return (
      <div className="product-variant-discount-editor">
        <div className="product-variant-discount-header">
          <strong>{title}</strong>
          <button
            type="button"
            className="cj-btn-sm"
            onClick={() => this.addDiscountTier(locationId, customerType)}
          >
            + Add tier
          </button>
        </div>
        {discounts.length === 0 ? (
          <p className="product-variant-discount-empty">No discount tiers</p>
        ) : (
          <div className="product-variant-discount-tiers">
            {discounts.map((tier, index) => (
              <div
                className="product-variant-discount-tier"
                key={`${locationId}-${customerType}-${index}`}
              >
                <label className="cj-label">
                  Quantity from
                  <input
                    type="number"
                    className="cj-input material-input"
                    aria-label={`Quantity from for ${title} tier ${index + 1}`}
                    min="0.01"
                    step="any"
                    value={tier.threshold}
                    onChange={(event) =>
                      this.updateDiscountTier(locationId, customerType, index, {
                        threshold: Number(event.target.value),
                      })
                    }
                  />
                </label>
                <label className="cj-label">
                  Discount (%)
                  <input
                    type="number"
                    className="cj-input material-input"
                    aria-label={`Discount percent for ${title} tier ${index + 1}`}
                    min="0"
                    max="100"
                    step="any"
                    value={tier.discount}
                    onChange={(event) =>
                      this.updateDiscountTier(locationId, customerType, index, {
                        discount: Number(event.target.value),
                      })
                    }
                  />
                </label>
                <button
                  type="button"
                  className="cj-btn-sm product-variant-discount-remove"
                  aria-label={`Remove ${title} tier ${index + 1}`}
                  onClick={() =>
                    this.removeDiscountTier(locationId, customerType, index)
                  }
                >
                  Remove
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  render() {
    const { variant, onRemove } = this.props;
    return (
      <div className="product-variant-editor-container">
        <div className="product-variant-editor-fields-2">
          <MLStringEditor
            caption="Variant Label"
            defaultValue={variant.label}
            onChange={(val) => this.update('label', val)}
          />
          <label className="cj-label">
            Weight
            <div style={{ display: 'flex', gap: '5px' }}>
              <input
                type="number"
                className="cj-input material-input"
                value={variant.weight}
                onChange={(e) => this.update('weight', Number(e.target.value))}
              />
              <input
                type="text"
                className="cj-input material-input"
                style={{ width: '60px' }}
                value={variant.weightUnit}
                onChange={(e) => this.update('weightUnit', e.target.value)}
              />
            </div>
          </label>
        </div>
        <div className="product-variant-editor-fields-2 product-variant-editor-prices">
          <div>
            {this.props.locations.map((location) => {
              const lPrice = variant.locationPrices?.find(
                (locationPrice) => locationPrice.locationId === location.id
              );
              return (
                <div
                  className="product-variant-editor-price-row"
                  key={location.id}
                >
                  <span className="product-variant-location-name">
                    Location: {location.name}
                  </span>
                  <label className="cj-label">
                    Individual Price
                    <input
                      type="number"
                      className="cj-input material-input"
                      value={lPrice?.individualPrice ?? ''}
                      onChange={(e) =>
                        this.updatePrice(location.id, {
                          individualPrice: Number(e.target.value),
                        })
                      }
                    />
                  </label>
                  <label className="cj-label">
                    {this.text(PROMOTION_COPY.compareAtPrice)}
                    <input
                      type="number"
                      className="cj-input material-input"
                      aria-label={this.text(PROMOTION_COPY.compareAtPrice)}
                      value={lPrice?.individualCompareAtPrice ?? ''}
                      aria-invalid={
                        lPrice?.individualCompareAtPrice != null &&
                        lPrice.individualCompareAtPrice <=
                          (lPrice.individualPrice ?? 0)
                      }
                      onChange={(e) =>
                        this.updatePrice(location.id, {
                          individualCompareAtPrice: e.target.value
                            ? Number(e.target.value)
                            : null,
                        })
                      }
                    />
                    {lPrice?.individualCompareAtPrice != null &&
                      lPrice.individualCompareAtPrice <=
                        (lPrice.individualPrice ?? 0) && (
                        <span className="product-variant-price-error" role="alert">
                          {this.text(PROMOTION_COPY.compareAtError)}
                        </span>
                      )}
                  </label>
                  <label className="cj-label">
                    Legal Entity Price
                    <input
                      type="number"
                      className="cj-input material-input"
                      value={lPrice?.legalEntityPrice ?? ''}
                      onChange={(e) =>
                        this.updatePrice(location.id, {
                          legalEntityPrice: e.target.value
                            ? Number(e.target.value)
                            : undefined,
                        })
                      }
                    />
                  </label>
                  <label className="cj-label">
                    {this.text(PROMOTION_COPY.legalCompareAtPrice)}
                    <input
                      type="number"
                      className="cj-input material-input"
                      aria-label={this.text(PROMOTION_COPY.legalCompareAtPrice)}
                      value={lPrice?.legalEntityCompareAtPrice ?? ''}
                      aria-invalid={
                        lPrice?.legalEntityCompareAtPrice != null &&
                        lPrice.legalEntityCompareAtPrice <=
                          (lPrice?.legalEntityPrice ??
                            lPrice?.individualPrice ??
                            0)
                      }
                      onChange={(e) =>
                        this.updatePrice(location.id, {
                          legalEntityCompareAtPrice: e.target.value
                            ? Number(e.target.value)
                            : null,
                        })
                      }
                    />
                    {lPrice?.legalEntityCompareAtPrice != null &&
                      lPrice.legalEntityCompareAtPrice <=
                        (lPrice?.legalEntityPrice ??
                          lPrice?.individualPrice ??
                          0) && (
                        <span className="product-variant-price-error" role="alert">
                          {this.text(PROMOTION_COPY.compareAtError)}
                        </span>
                      )}
                  </label>
                  <label className="cj-label">
                    {this.text(PROMOTION_COPY.discountEndsAt)}
                    <input
                      type="datetime-local"
                      className="cj-input material-input"
                      aria-label={this.text(PROMOTION_COPY.discountEndsAt)}
                      value={this.formatDateTimeLocal(lPrice?.discountEndsAt)}
                      onChange={(e) =>
                        this.updatePrice(location.id, {
                          discountEndsAt: e.target.value
                            ? new Date(e.target.value).toISOString()
                            : null,
                        })
                      }
                    />
                  </label>
                  <p className="product-variant-promotion-hint">
                    {this.text(PROMOTION_COPY.compareAtHint)}
                  </p>
                  {this.renderDiscountEditor(
                    location.id,
                    'individual',
                    'Individual customer discounts',
                    lPrice?.individualDiscounts ?? []
                  )}
                  {this.renderDiscountEditor(
                    location.id,
                    'legal',
                    'Legal entity discounts',
                    lPrice?.legalDiscounts ?? []
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <button
          type="button"
          className="cj-btn-sm"
          style={{ marginTop: '8px', color: '#d9534f' }}
          onClick={onRemove}
        >
          Remove variant
        </button>
      </div>
    );
  }
}
