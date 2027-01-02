/// <reference types="vitest/globals" />
// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { PublicProductData } from '@df/types/product';
import { ProductCard } from './ProductCard';

describe('ProductCard', () => {
  it('renders non-empty product tags in the current language', () => {
    const product: PublicProductData = {
      name: 'Vegetable soup',
      isPublic: true,
      variants: [],
      stockBalances: [],
      tags: [
        { default: 'Spicy', ts: {} },
        { default: 'Seasonal', ts: { en: 'In season' } },
        { default: '   ', ts: {} },
      ],
    };

    render(
      <ProductCard
        product={product}
        onAddToBasket={() => {}}
        showOnlyInStock={false}
      />
    );

    expect(screen.getByText('Spicy')).toBeInTheDocument();
    expect(screen.getByText('In season')).toBeInTheDocument();
    expect(screen.queryByText('Seasonal')).not.toBeInTheDocument();
    expect(document.querySelectorAll('.product-tag')).toHaveLength(2);
  });

  it('offers a product question action beside the product name', () => {
    const product: PublicProductData = {
      id: 'product-1',
      name: 'Tiramisu',
      isPublic: true,
      variants: [],
      stockBalances: [],
    };
    const onAskAboutProduct = vi.fn();

    render(
      <ProductCard
        product={product}
        onAddToBasket={() => {}}
        onAskAboutProduct={onAskAboutProduct}
        currentLocation="location-1"
        showOnlyInStock={false}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Ask about Tiramisu' }));
    expect(onAskAboutProduct).toHaveBeenCalledWith(product);
  });

  it('shows an active direct promotion and hides quantity tiers', () => {
    const product: PublicProductData = {
      id: 'product-1',
      name: 'Chocolate cake',
      isPublic: true,
      variants: [
        {
          id: 'variant-1',
          label: 'Large',
          locationPrices: [
            {
              locationId: 'location-1',
              individualPrice: 600,
              individualCompareAtPrice: 750,
              individualDiscounts: [{ threshold: 2, discount: 10 }],
            },
          ],
          isWeightBased: false,
          weight: 1,
          weightUnit: 'kg',
        },
      ],
      stockBalances: [],
    };

    render(
      <ProductCard
        product={product}
        currentLocation="location-1"
        onAddToBasket={() => {}}
        showOnlyInStock={false}
      />
    );

    expect(screen.getByText('750.00 -')).toBeInTheDocument();
    expect(screen.getByText('-20% Promotion')).toBeInTheDocument();
    expect(document.querySelector('.product-discount-tier')).toBeNull();
  });
});
