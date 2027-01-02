import type {
  CashierProductInput,
  CashierSalesFilters,
  ICashierOrder,
  ICashierProduct,
} from '@df/types/cashier';
import Proto, { IProtoProps, IProtoState } from '../../proto';
import { MLSTRING_FIELDS } from '../../types/gql';
import './StaffSales.css';

const SALES_FIELDS = `
  id
  number
  totalPrice
  paymentMethod
  isPaid
  createdAt
  products {
    id
    productId
    variantId
    quantity
    variantLabel
    price
    product {
      id
      name ${MLSTRING_FIELDS}
    }
  }
`;

const INVENTORY_QUERY = `
  query CashierInventory($locationId: String) {
    getPublicProductsWithStock(locationId: $locationId) {
      id
      name ${MLSTRING_FIELDS}
      variants {
        id
        label ${MLSTRING_FIELDS}
        isWeightBased
        weight
        weightUnit
        locationPrices {
          locationId
          individualPrice
          isAvailable
        }
      }
      stockBalances {
        productId
        variantId
        variantLabel
        physical_balance
        reserved_balance
      }
    }
    cashierDraft {
      ${SALES_FIELDS}
    }
  }
`;

const SALES_QUERY = `
  query CashierSales(
    $fromDate: String
    $toDate: String
    $productId: ID
    $paymentMethod: String
  ) {
    cashierSales(
      fromDate: $fromDate
      toDate: $toDate
      productId: $productId
      paymentMethod: $paymentMethod
    ) {
      ${SALES_FIELDS}
    }
  }
`;

const OPEN_SALE_MUTATION = `
  mutation {
    openCashierSale {
      ${SALES_FIELDS}
    }
  }
`;

const UPDATE_CART_MUTATION = `
  mutation UpdateCashierCart($orderId: ID!, $products: [OrderProductInput!]!) {
    updateCashierCart(orderId: $orderId, products: $products) {
      ${SALES_FIELDS}
    }
  }
`;

const CANCEL_SALE_MUTATION = `
  mutation CancelCashierSale($orderId: ID!) {
    cancelCashierSale(orderId: $orderId)
  }
`;

const COMPLETE_SALE_MUTATION = `
  mutation CompleteCashierSale($orderId: ID!, $paymentMethod: String!) {
    completeCashierSale(orderId: $orderId, paymentMethod: $paymentMethod) {
      ${SALES_FIELDS}
    }
  }
`;

interface StaffSalesState extends IProtoState {
  loading: boolean;
  saving: boolean;
  error: string | null;
  notice: string | null;
  products: ICashierProduct[];
  draft: ICashierOrder | null;
  sales: ICashierOrder[];
  search: string;
  selectedProductId: string;
  selectedVariantId: string;
  addQuantity: string;
  paymentMethod: string;
  fromDate: string;
  toDate: string;
  productFilter: string;
  paymentFilter: string;
}

interface StaffSalesProps extends IProtoProps {}

function localDate(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function variantText(
  label: ICashierProduct['variants'][number]['label']
): string {
  if (typeof label === 'string') return label;
  return label.default ?? Object.values(label.ts ?? {}).find(Boolean) ?? '';
}

class StaffSales extends Proto<StaffSalesProps, StaffSalesState> {
  private refreshTimer: ReturnType<typeof setInterval> | null = null;

  state: StaffSalesState = {
    user: this.props.user,
    companyInfo: this.props.companyInfo,
    currentLocation: this.props.currentLocation,
    loading: true,
    saving: false,
    error: null,
    notice: null,
    products: [],
    draft: null,
    sales: [],
    search: '',
    selectedProductId: '',
    selectedVariantId: '',
    addQuantity: '1',
    paymentMethod: '',
    fromDate: localDate(new Date()),
    toDate: localDate(new Date()),
    productFilter: '',
    paymentFilter: '',
  };

  componentDidMount() {
    void this.loadInitial();
    this.refreshTimer = setInterval(() => {
      if (!this.state.saving) {
        void this.refreshInventory().catch((error: unknown) => {
          this.setState({
            error:
              error instanceof Error
                ? error.message
                : 'Failed to refresh stock',
          });
        });
      }
    }, 60_000);
  }

  componentWillUnmount() {
    if (this.refreshTimer) clearInterval(this.refreshTimer);
  }

  private loadInitial = async () => {
    this.setState({ loading: true, error: null });
    try {
      await Promise.all([this.refreshInventory(), this.loadSales()]);
    } catch (error) {
      this.setState({
        error:
          error instanceof Error ? error.message : 'Failed to load sales data',
      });
    } finally {
      this.setState({ loading: false });
    }
  };

  private refreshInventory = async () => {
    const data = await this.gql<{
      getPublicProductsWithStock: ICashierProduct[];
      cashierDraft: ICashierOrder | null;
    }>(INVENTORY_QUERY, { locationId: this.props.currentLocation });
    this.setState((state) => ({
      products: data.getPublicProductsWithStock,
      draft: state.saving ? state.draft : data.cashierDraft,
      selectedProductId:
        state.selectedProductId || data.getPublicProductsWithStock[0]?.id || '',
      selectedVariantId:
        state.selectedVariantId ||
        data.getPublicProductsWithStock[0]?.variants[0]?.id ||
        '',
    }));
  };

  private loadSales = async () => {
    const filters: CashierSalesFilters = {
      fromDate: this.state.fromDate || null,
      toDate: this.state.toDate || null,
      productId: this.state.productFilter || null,
      paymentMethod: this.state.paymentFilter || null,
    };
    const data = await this.gql<{ cashierSales: ICashierOrder[] }>(
      SALES_QUERY,
      { ...filters }
    );
    this.setState({ sales: data.cashierSales });
  };

  private withSaving = async <T,>(
    action: () => Promise<T>
  ): Promise<T | null> => {
    this.setState({ saving: true, error: null, notice: null });
    try {
      return await action();
    } catch (error) {
      this.setState({
        error:
          error instanceof Error ? error.message : 'Cashier request failed',
      });
      return null;
    } finally {
      this.setState({ saving: false });
    }
  };

  private startSale = async () => {
    const data = await this.withSaving(() =>
      this.gql<{ openCashierSale: ICashierOrder }>(OPEN_SALE_MUTATION)
    );
    if (data)
      this.setState({ draft: data.openCashierSale, notice: 'Sale started.' });
  };

  private saveCart = async (products: CashierProductInput[]) => {
    if (!this.state.draft) return;
    const data = await this.withSaving(() =>
      this.gql<{ updateCashierCart: ICashierOrder }>(UPDATE_CART_MUTATION, {
        orderId: this.state.draft!.id,
        products,
      })
    );
    if (data) {
      this.setState({ draft: data.updateCashierCart });
      try {
        await this.refreshInventory();
      } catch (error) {
        this.setState({
          error:
            error instanceof Error ? error.message : 'Failed to refresh stock',
        });
      }
      return;
    }
    try {
      await this.refreshInventory();
    } catch (error) {
      this.setState({
        error:
          error instanceof Error ? error.message : 'Failed to refresh the cart',
      });
    }
  };

  private addSelectedProduct = () => {
    const quantity = Number(this.state.addQuantity);
    const product = this.state.products.find(
      (item) => item.id === this.state.selectedProductId
    );
    if (
      !product ||
      !this.state.draft ||
      !Number.isFinite(quantity) ||
      quantity <= 0
    ) {
      this.setState({ error: 'Choose a product and enter a valid quantity.' });
      return;
    }
    const variant = product.variants.find(
      (item) => item.id === this.state.selectedVariantId
    );
    if (!variant) {
      this.setState({ error: 'Choose an available product variant.' });
      return;
    }
    const lines = this.state.draft.products.map((item) => ({
      productId: item.productId,
      variantId: item.variantId,
      quantity: item.quantity,
      variantLabel: item.variantLabel,
    }));
    const existing = lines.find(
      (item) => item.productId === product.id && item.variantId === variant.id
    );
    if (existing) existing.quantity += quantity;
    else {
      lines.push({
        productId: product.id,
        variantId: variant.id,
        quantity,
        variantLabel: variantText(variant.label),
      });
    }
    void this.saveCart(lines);
  };

  private changeQuantity = (lineId: string, value: string) => {
    if (!this.state.draft) return;
    const quantity = Number(value);
    const line = this.state.draft.products.find((item) => item.id === lineId);
    if (!line || !Number.isFinite(quantity) || quantity <= 0) return;
    void this.saveCart(
      this.state.draft.products.map((item) => ({
        productId: item.productId,
        variantId: item.variantId,
        quantity: item.id === lineId ? quantity : item.quantity,
        variantLabel: item.variantLabel,
      }))
    );
  };

  private removeLine = (lineId: string) => {
    if (!this.state.draft) return;
    void this.saveCart(
      this.state.draft.products
        .filter((item) => item.id !== lineId)
        .map((item) => ({
          productId: item.productId,
          variantId: item.variantId,
          quantity: item.quantity,
          variantLabel: item.variantLabel,
        }))
    );
  };

  private cancelSale = async () => {
    if (!this.state.draft) return;
    const orderId = this.state.draft.id;
    const data = await this.withSaving(() =>
      this.gql<{ cancelCashierSale: boolean }>(CANCEL_SALE_MUTATION, {
        orderId,
      })
    );
    if (data?.cancelCashierSale) {
      this.setState({ draft: null, notice: 'Sale cancelled.' });
      try {
        await this.refreshInventory();
      } catch (error) {
        this.setState({
          error:
            error instanceof Error ? error.message : 'Failed to refresh stock',
        });
      }
    }
  };

  private completeSale = async () => {
    if (!this.state.draft || !this.state.paymentMethod) {
      this.setState({
        error: 'Choose a payment method before completing the sale.',
      });
      return;
    }
    const data = await this.withSaving(() =>
      this.gql<{ completeCashierSale: ICashierOrder }>(COMPLETE_SALE_MUTATION, {
        orderId: this.state.draft!.id,
        paymentMethod: this.state.paymentMethod,
      })
    );
    if (data) {
      this.setState({ draft: null, notice: 'Sale completed.' });
      try {
        await Promise.all([this.refreshInventory(), this.loadSales()]);
      } catch (error) {
        this.setState({
          error:
            error instanceof Error ? error.message : 'Failed to refresh sales',
        });
      }
    }
  };

  private applyFilters = async () => {
    this.setState({ error: null });
    try {
      await this.loadSales();
    } catch (error) {
      this.setState({
        error:
          error instanceof Error ? error.message : 'Failed to filter sales',
      });
    }
  };

  private getAvailableQuantity(
    product: ICashierProduct,
    variantId: string,
    variantLabel: string
  ) {
    const balance = product.stockBalances.find(
      (item) =>
        item.variantId === variantId ||
        (!item.variantId && item.variantLabel === variantLabel)
    );
    return Math.max(
      0,
      (balance?.physical_balance ?? 0) - (balance?.reserved_balance ?? 0)
    );
  }

  render() {
    const { companyInfo, currentLocation } = this.props;
    const location = companyInfo?.locations.find(
      (item) => item.id === currentLocation
    );
    const paymentMethods = location?.availablePaymentMethods ?? [];
    const selectedProduct = this.state.products.find(
      (item) => item.id === this.state.selectedProductId
    );
    const selectedVariant = selectedProduct?.variants.find(
      (item) => item.id === this.state.selectedVariantId
    );
    const visibleProducts = this.state.products.filter((product) =>
      this.toString(
        typeof product.name === 'string'
          ? { default: product.name, ts: {} }
          : product.name
      )
        .toLowerCase()
        .includes(this.state.search.toLowerCase())
    );

    return (
      <div className="section-inner tool-page-inner staff-sales">
        <div className="staff-sales-header">
          <div>
            <p className="section-label">Staff</p>
            <h1 className="section-title">Sales</h1>
            <p className="section-desc">
              Cashier workspace and completed sales.
            </p>
          </div>
          <button
            className="staff-sales-primary"
            type="button"
            onClick={() => void this.startSale()}
            disabled={this.state.saving || Boolean(this.state.draft)}
          >
            New sale
          </button>
        </div>

        {this.state.error && (
          <div className="staff-sales-error" role="alert">
            {this.state.error}
          </div>
        )}
        {this.state.notice && (
          <div className="staff-sales-notice" role="status">
            {this.state.notice}
          </div>
        )}

        {this.state.loading ? (
          <p>Loading sales data…</p>
        ) : this.state.draft ? (
          <section className="staff-sales-panel" aria-label="Current sale">
            <div className="staff-sales-panel-heading">
              <div>
                <h2>Sale {this.state.draft.number}</h2>
                <p>Available stock is refreshed every minute.</p>
              </div>
              <button
                type="button"
                className="staff-sales-secondary"
                onClick={() => void this.cancelSale()}
                disabled={this.state.saving}
              >
                Cancel sale
              </button>
            </div>

            <div className="staff-sales-add-row">
              <label>
                Find product
                <input
                  type="search"
                  value={this.state.search}
                  onChange={(event) =>
                    this.setState({
                      search: event.target.value,
                      selectedProductId: '',
                      selectedVariantId: '',
                    })
                  }
                  placeholder="Product name"
                />
              </label>
              <label>
                Product
                <select
                  value={this.state.selectedProductId}
                  onChange={(event) => {
                    const product = this.state.products.find(
                      (item) => item.id === event.target.value
                    );
                    const variant =
                      product?.variants.find(
                        (item) =>
                          item.locationPrices.some(
                            (price) =>
                              price.locationId === currentLocation &&
                              price.isAvailable
                          ) &&                           this.getAvailableQuantity(
                            product,
                            item.id,
                            variantText(item.label)
                          ) > 0
                      ) ?? product?.variants[0];
                    this.setState({
                      selectedProductId: event.target.value,
                      selectedVariantId: variant?.id ?? '',
                    });
                  }}
                >
                  <option value={''}>Choose product...</option>
                  {visibleProducts
                    .sort((a, b) =>
                      this.toString(a.name).localeCompare(this.toString(b.name))
                    )
                    .map((product) => (
                      <option key={product.id} value={product.id}>
                        {this.toString(
                          typeof product.name === 'string'
                            ? { default: product.name, ts: {} }
                            : product.name
                        )}
                      </option>
                    ))}
                </select>
              </label>
              <label>
                Variant
                <select
                  value={this.state.selectedVariantId}
                  onChange={(event) =>
                    this.setState({ selectedVariantId: event.target.value })
                  }
                  disabled={!selectedProduct}
                >
                  {selectedProduct?.variants.map((variant) => {
                    const available = this.getAvailableQuantity(
                      selectedProduct,
                      variant.id,
                      variantText(variant.label)
                    );
                    return (
                      <option
                        key={variant.id}
                        value={variant.id}
                        disabled={
                          !variant.locationPrices.some(
                            (price) =>
                              price.locationId === currentLocation &&
                              price.isAvailable
                          ) || available <= 0
                        }
                      >
                        {variantText(variant.label)} — {available} available
                      </option>
                    );
                  })}
                </select>
              </label>
              <label>
                Quantity
                <input
                  type="number"
                  min="0.001"
                  step={selectedVariant?.isWeightBased ? 'any' : '1'}
                  value={this.state.addQuantity}
                  onChange={(event) =>
                    this.setState({ addQuantity: event.target.value })
                  }
                />
              </label>
              <button
                type="button"
                className="staff-sales-primary"
                onClick={this.addSelectedProduct}
                disabled={
                  this.state.saving || !selectedProduct || !selectedVariant
                }
              >
                Add to sale
              </button>
            </div>

            <div className="staff-sales-table-wrap">
              <table className="staff-sales-table">
                <thead>
                  <tr>
                    <th>Product</th>
                    <th>Variant</th>
                    <th>Quantity</th>
                    <th>Line total</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {this.state.draft.products.map((line) => (
                    <tr key={line.id}>
                      <td>
                        {this.toString(
                          typeof line.product.name === 'string'
                            ? { default: line.product.name, ts: {} }
                            : line.product.name
                        )}
                      </td>
                      <td>{line.variantLabel || '—'}</td>
                      <td>
                        <input
                          aria-label={`Quantity for ${line.productId}`}
                          type="number"
                          min="0.001"
                          step="any"
                          defaultValue={line.quantity}
                          onBlur={(event) =>
                            this.changeQuantity(line.id, event.target.value)
                          }
                          disabled={this.state.saving}
                        />
                      </td>
                      <td>{this.toCurrency(line.price ?? 0)}</td>
                      <td>
                        <button
                          type="button"
                          className="staff-sales-remove"
                          onClick={() => this.removeLine(line.id)}
                          disabled={this.state.saving}
                        >
                          Remove
                        </button>
                      </td>
                    </tr>
                  ))}
                  {this.state.draft.products.length === 0 && (
                    <tr>
                      <td colSpan={5}>Add products to start the sale.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            <div className="staff-sales-checkout">
              <label>
                Payment method
                <select
                  value={this.state.paymentMethod}
                  onChange={(event) =>
                    this.setState({ paymentMethod: event.target.value })
                  }
                >
                  <option value="">Select payment method</option>
                  {paymentMethods.map((method) => (
                    <option key={method} value={method}>
                      {this.ML(method)}
                    </option>
                  ))}
                </select>
              </label>
              <strong className="staff-sales-total">
                Total: {this.toCurrency(this.state.draft.totalPrice)}
              </strong>
              <button
                type="button"
                className="staff-sales-primary"
                onClick={() => void this.completeSale()}
                disabled={
                  this.state.saving || this.state.draft.products.length === 0
                }
              >
                Complete sale
              </button>
            </div>
          </section>
        ) : (
          <section className="staff-sales-panel staff-sales-empty">
            <h2>No active sale</h2>
            <p>Start a new sale to add products to the cashier cart.</p>
          </section>
        )}

        <section className="staff-sales-panel">
          <div className="staff-sales-panel-heading">
            <div>
              <h2>Completed sales</h2>
              <p>Filter by date, product, or payment method.</p>
            </div>
          </div>
          <div className="staff-sales-filters">
            <label>
              From
              <input
                type="date"
                value={this.state.fromDate}
                onChange={(event) =>
                  this.setState({ fromDate: event.target.value })
                }
              />
            </label>
            <label>
              To
              <input
                type="date"
                value={this.state.toDate}
                onChange={(event) =>
                  this.setState({ toDate: event.target.value })
                }
              />
            </label>
            <label>
              Product
              <select
                value={this.state.productFilter}
                onChange={(event) =>
                  this.setState({ productFilter: event.target.value })
                }
              >
                <option value="">All products</option>
                {this.state.products.map((product) => (
                  <option key={product.id} value={product.id}>
                    {this.toString(
                      typeof product.name === 'string'
                        ? { default: product.name, ts: {} }
                        : product.name
                    )}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Payment
              <select
                value={this.state.paymentFilter}
                onChange={(event) =>
                  this.setState({ paymentFilter: event.target.value })
                }
              >
                <option value="">All methods</option>
                {paymentMethods.map((method) => (
                  <option key={method} value={method}>
                    {this.ML(method)}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              className="staff-sales-secondary"
              onClick={() => void this.applyFilters()}
            >
              Apply filters
            </button>
          </div>
          <div className="staff-sales-table-wrap">
            <table className="staff-sales-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Sale</th>
                  <th>Products</th>
                  <th>Payment</th>
                  <th>Total</th>
                </tr>
              </thead>
              <tbody>
                {this.state.sales.map((sale) => (
                  <tr key={sale.id}>
                    <td>{this.toLocalDate(sale.createdAt)}</td>
                    <td>{sale.number}</td>
                    <td>
                      {sale.products
                        .map(
                          (line) =>
                            `${this.toString(
                              typeof line.product.name === 'string'
                                ? { default: line.product.name, ts: {} }
                                : line.product.name
                            )} × ${line.quantity}`
                        )
                        .join(', ')}
                    </td>
                    <td>
                      {sale.paymentMethod ? this.ML(sale.paymentMethod) : '—'}
                    </td>
                    <td>{this.toCurrency(sale.totalPrice)}</td>
                  </tr>
                ))}
                {this.state.sales.length === 0 && (
                  <tr>
                    <td colSpan={5}>No sales match these filters.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    );
  }
}

export default StaffSales;
