/// <reference types="vitest/globals" />
// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { PublicProductData } from '@df/types/product';
import Products from './Products';

afterEach(cleanup);

describe('Products tag filters', () => {
  it('filters cards by any of the selected tags', () => {
    const products: PublicProductData[] = [
      {
        name: 'Spicy soup',
        isPublic: true,
        variants: [],
        stockBalances: [],
        tags: ['Spicy', 'Vegan'],
      },
      {
        name: 'Hot sauce',
        isPublic: true,
        variants: [],
        stockBalances: [],
        tags: ['Spicy'],
      },
      {
        name: 'Green salad',
        isPublic: true,
        variants: [],
        stockBalances: [],
        tags: ['Vegan'],
      },
    ];

    render(
      <Products
        products={products}
        chapters={[]}
        onAddToBasket={() => {}}
        onLegalEntityCtaClick={() => {}}
      />
    );

    const spicyFilter = screen.getByRole('button', { name: 'Spicy' });
    const veganFilter = screen.getByRole('button', { name: 'Vegan' });

    fireEvent.click(spicyFilter);
    expect(spicyFilter).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('Spicy soup')).toBeInTheDocument();
    expect(screen.getByText('Hot sauce')).toBeInTheDocument();
    expect(screen.queryByText('Green salad')).not.toBeInTheDocument();

    fireEvent.click(veganFilter);
    expect(veganFilter).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('Green salad')).toBeInTheDocument();

    fireEvent.click(spicyFilter);
    expect(spicyFilter).toHaveAttribute('aria-pressed', 'false');
    expect(screen.queryByText('Hot sauce')).not.toBeInTheDocument();
    expect(screen.getByText('Green salad')).toBeInTheDocument();
  });

  it('resets the search, selected tags, and in-stock filter', () => {
    const products: PublicProductData[] = [
      {
        name: 'Spicy soup',
        isPublic: true,
        variants: [],
        stockBalances: [],
        tags: ['Spicy'],
      },
      {
        name: 'Green salad',
        isPublic: true,
        variants: [],
        stockBalances: [],
        tags: ['Vegan'],
      },
    ];

    render(
      <Products
        products={products}
        chapters={[]}
        onAddToBasket={() => {}}
        onLegalEntityCtaClick={() => {}}
      />
    );

    const searchInput = screen.getByPlaceholderText('Search products...');
    fireEvent.change(searchInput, { target: { value: 'soup' } });

    const spicyFilter = screen.getByRole('button', { name: 'Spicy' });
    fireEvent.click(spicyFilter);
    expect(spicyFilter).toHaveAttribute('aria-pressed', 'true');

    const stockFilter = screen.getByRole('switch');
    fireEvent.click(stockFilter);
    expect(stockFilter).toHaveAttribute('aria-checked', 'true');

    fireEvent.click(screen.getByRole('button', { name: 'Reset filters' }));

    expect(searchInput).toHaveValue('');
    expect(spicyFilter).toHaveAttribute('aria-pressed', 'false');
    expect(stockFilter).toHaveAttribute('aria-checked', 'false');
    expect(screen.getByText('Spicy soup')).toBeInTheDocument();
    expect(screen.getByText('Green salad')).toBeInTheDocument();
  });
});
