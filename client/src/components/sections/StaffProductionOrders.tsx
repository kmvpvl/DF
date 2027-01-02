import { type ChangeEvent, type FormEvent } from 'react';
import Proto, { type IProtoProps, type IProtoState } from '../../proto';
import { MLSTRING_FIELDS } from '../../types/gql';
import type {
  IProductionOrder,
  IProductionProduct,
} from '@df/types/production';

const QUERY = `
  query($status: ProductionOrderStatus, $fromDate: String, $toDate: String) {
    productionOrders(status: $status, fromDate: $fromDate, toDate: $toDate) {
      id orderNumber status productId variantId variantLabel plannedQuantity actualQuantity
      locationId location { id name } destinationLocationId destinationLocation { id name }
      processMapName notes dueAt readyAt createdAt updatedAt canManage
      product { id name ${MLSTRING_FIELDS} variants { id label ${MLSTRING_FIELDS}  weight weightUnit } }
    }
    products { id name ${MLSTRING_FIELDS} variants { id label ${MLSTRING_FIELDS}  weight weightUnit} }
  }
`;

const PROCESS_MAPS_QUERY = `
  query($productId: ID!) {
    processMaps(productId: $productId) {
      id
      name
      variantId
    }
  }
`;

const CREATE = `
  mutation($input: CreateProductionOrderInput!) {
    createProductionOrder(input: $input) { id }
  }
`;

const UPDATE = `
  mutation($id: ID!, $input: UpdateProductionOrderInput!) {
    updateProductionOrder(id: $id, input: $input) { id status actualQuantity readyAt }
  }
`;

const COMPLETE = `
  mutation($id: ID!, $actualQuantity: Float!) {
    completeProductionOrder(id: $id, actualQuantity: $actualQuantity) { id status actualQuantity readyAt }
  }
`;

interface State extends IProtoState {
  orders: IProductionOrder[];
  products: IProductionProduct[];
  loading: boolean;
  saving: boolean;
  error: string | null;
  notice: string | null;
  statusFilter: string;
  fromDate: string;
  toDate: string;
  adding: boolean;
  productId: string;
  variantId: string;
  variantLabel: string;
  processMaps: { id: string; name: string; variantId: string | null }[];
  processMapLoading: boolean;
  processMapId: string;
  destinationLocationId: string;
  notes: string;
  dueAt: string;
  plannedQuantity: string;
  actualQuantity: Record<string, string>;
}

function dateValue(offset = 0) {
  const date = new Date();
  date.setDate(date.getDate() + offset);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export default class StaffProductionOrders extends Proto<IProtoProps, State> {
  state: State = {
    orders: [],
    products: [],
    loading: false,
    saving: false,
    error: null,
    notice: null,
    statusFilter: 'ALL',
    fromDate: dateValue(-6),
    toDate: dateValue(),
    adding: false,
    productId: '',
    variantId: '',
    variantLabel: '',
    processMaps: [],
    processMapLoading: false,
    processMapId: '',
    destinationLocationId: this.props.currentLocation || '',
    notes: '',
    dueAt: '',
    plannedQuantity: '',
    actualQuantity: {},
  };

  componentDidMount() {
    void this.load();
  }

  private load = async () => {
    this.setState({ loading: true, error: null });
    try {
      const data = await this.gql<{
        productionOrders: IProductionOrder[];
        products: IProductionProduct[];
      }>(QUERY, {
        status:
          this.state.statusFilter === 'ALL'
            ? undefined
            : this.state.statusFilter,
        fromDate: this.state.fromDate || undefined,
        toDate: this.state.toDate || undefined,
      });
      this.setState({
        loading: false,
        orders: data.productionOrders,
        products: data.products,
      });
    } catch (error) {
      this.setState({
        loading: false,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  };

  private loadProcessMaps = async (productId: string) => {
    if (!productId) {
      this.setState({ processMaps: [], processMapLoading: false });
      return;
    }
    this.setState({ processMaps: [], processMapLoading: true });
    try {
      const data = await this.gql<{
        processMaps: State['processMaps'];
      }>(PROCESS_MAPS_QUERY, { productId });
      if (this.state.productId === productId) {
        this.setState({
          processMaps: data.processMaps,
          processMapLoading: false,
        });
      }
    } catch (error) {
      if (this.state.productId === productId) {
        this.setState({
          processMapLoading: false,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }
  };

  private create = async (event: FormEvent) => {
    event.preventDefault();
    if (!this.state.productId || !this.state.variantId) {
      this.setState({ error: this.ML('Choose a product and variant.') });
      return;
    }
    const availableMaps = this.state.processMaps.filter(
      (processMap) => processMap.variantId === this.state.variantId
    );
    if (availableMaps.length > 0 && !this.state.processMapId) {
      this.setState({
        error: this.ML('Choose a process map for this variant.'),
      });
      return;
    }
    const plannedQuantity =
      this.state.plannedQuantity === ''
        ? null
        : Number(this.state.plannedQuantity);
    if (
      plannedQuantity !== null &&
      (!Number.isFinite(plannedQuantity) || plannedQuantity < 0)
    ) {
      this.setState({ error: this.ML('Enter a valid planned quantity.') });
      return;
    }
    this.setState({ saving: true, error: null, notice: null });
    try {
      await this.gql(CREATE, {
        input: {
          productId: this.state.productId,
          variantId: this.state.variantId,
          variantLabel: this.state.variantLabel,
          processMapId: this.state.processMapId || null,
          plannedQuantity,
          destinationLocationId: this.state.destinationLocationId || null,
          notes: this.state.notes || null,
          dueAt: this.state.dueAt || null,
        },
      });
      this.setState({
        saving: false,
        adding: false,
        productId: '',
        variantId: '',
        variantLabel: '',
        processMaps: [],
        processMapId: '',
        notes: '',
        dueAt: '',
        plannedQuantity: '',
        notice: this.ML('Production order created.'),
      });
      await this.load();
    } catch (error) {
      this.setState({
        saving: false,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  };

  private updateStatus = async (order: IProductionOrder, status: string) => {
    this.setState({ saving: true, error: null, notice: null });
    try {
      await this.gql(UPDATE, { id: order.id, input: { status } });
      this.setState({
        saving: false,
        notice: this.ML('Production order updated.'),
      });
      await this.load();
    } catch (error) {
      this.setState({
        saving: false,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  };

  private complete = async (order: IProductionOrder) => {
    const actualQuantity = Number(this.state.actualQuantity[order.id]);
    if (!Number.isFinite(actualQuantity) || actualQuantity < 0) {
      this.setState({ error: this.ML('Enter the actual quantity.') });
      return;
    }
    this.setState({ saving: true, error: null, notice: null });
    try {
      await this.gql(COMPLETE, { id: order.id, actualQuantity });
      this.setState({
        saving: false,
        notice: this.ML('Production order completed.'),
      });
      await this.load();
    } catch (error) {
      this.setState({
        saving: false,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  };

  render() {
    const selectedProduct = this.state.products.find(
      (product) => product.id === this.state.productId
    );
    const processMapsForVariant = this.state.processMaps.filter(
      (processMap) => processMap.variantId === this.state.variantId
    );
    const locations = this.props.companyInfo?.locations || [];
    const statuses = [
      'DRAFT',
      'PLANNED',
      'IN_PROGRESS',
      'COMPLETED',
      'CANCELLED',
    ];
    return (
      <div className="section-inner tool-page-inner">
        <p className="section-label">{this.ML('Staff')}</p>
        <h1 className="section-title">{this.ML('Production orders')}</h1>
        {this.state.error && (
          <div className="notice error">{this.state.error}</div>
        )}
        {this.state.notice && (
          <div className="notice success">{this.state.notice}</div>
        )}

        <div className="movement-filters">
          <label>
            <span>{this.ML('Status')}</span>
            <select
              value={this.state.statusFilter}
              onChange={(event: ChangeEvent<HTMLSelectElement>) =>
                this.setState({ statusFilter: event.target.value })
              }
            >
              <option value="ALL">{this.ML('All statuses')}</option>
              {statuses.map((status) => (
                <option key={status} value={status}>
                  {status}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>{this.ML('From')}</span>
            <input
              type="date"
              value={this.state.fromDate}
              onChange={(event) =>
                this.setState({ fromDate: event.target.value })
              }
            />
          </label>
          <label>
            <span>{this.ML('To')}</span>
            <input
              type="date"
              value={this.state.toDate}
              onChange={(event) =>
                this.setState({ toDate: event.target.value })
              }
            />
          </label>
          <button
            className="secondary-button"
            type="button"
            onClick={() => void this.load()}
          >
            {this.ML('Show')}
          </button>
          <button
            className="primary-button"
            type="button"
            onClick={() => this.setState({ adding: !this.state.adding })}
          >
            {this.ML('Create order')}
          </button>
        </div>

        {this.state.adding && (
          <form className="movement-create-form" onSubmit={this.create}>
            <label>
              <span>{this.ML('Product')}</span>
              <select
                value={this.state.productId}
                onChange={(event) => {
                  const productId = event.target.value;
                  this.setState({
                    productId,
                    variantId: '',
                    variantLabel: '',
                    processMapId: '',
                  }, () => void this.loadProcessMaps(productId));
                }}
              >
                <option value="">-</option>
                {this.state.products
                  .sort((a, b) =>
                    this.toString(a.name).localeCompare(this.toString(b.name))
                  )
                  .map((product) => (
                    <option key={product.id} value={product.id}>
                      {this.toString(product.name)}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              <span>{this.ML('Variant')}</span>
              <select
                value={this.state.variantId}
                onChange={(event) => {
                  const variant = selectedProduct?.variants.find(
                    (item) => item.id === event.target.value
                  );
                  this.setState({
                    variantId: event.target.value,
                    processMapId: '',
                    variantLabel: variant
                      ? typeof variant.label === 'string'
                        ? variant.label
                        : variant.label.default
                      : '',
                  });
                }}
              >
                <option value="">-</option>
                {selectedProduct?.variants.map((variant) => (
                  <option key={variant.id} value={variant.id}>
                    {this.toString(variant.label)}{' '}
                    {`${variant.weight}${variant.weightUnit}`}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>{this.ML('Destination location')}</span>
              <select
                value={this.state.destinationLocationId}
                onChange={(event) =>
                  this.setState({ destinationLocationId: event.target.value })
                }
              >
                {locations.map((location) => (
                  <option key={location.id} value={location.id}>
                    {location.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>{this.ML('Planned quantity')}</span>
              <input
                type="number"
                min="0"
                step="0.001"
                value={this.state.plannedQuantity}
                placeholder={this.ML('Automatic')}
                onChange={(event) =>
                  this.setState({ plannedQuantity: event.target.value })
                }
              />
            </label>
            <label>
              <span>{this.ML('Process map')}</span>
              <select
                value={this.state.processMapId}
                disabled={
                  this.state.processMapLoading || !this.state.variantId
                }
                required={processMapsForVariant.length > 0}
                onChange={(event) =>
                  this.setState({ processMapId: event.target.value })
                }
              >
                <option value="">
                  {this.state.processMapLoading
                    ? this.ML('Loading...')
                    : this.ML('Select process map')}
                </option>
                {processMapsForVariant.map((processMap) => (
                  <option key={processMap.id} value={processMap.id}>
                    {processMap.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>{this.ML('Due at')}</span>
              <input
                type="datetime-local"
                value={this.state.dueAt}
                onChange={(event) =>
                  this.setState({ dueAt: event.target.value })
                }
              />
            </label>
            <label>
              <span>{this.ML('Notes')}</span>
              <input
                value={this.state.notes}
                onChange={(event) =>
                  this.setState({ notes: event.target.value })
                }
              />
            </label>
            <button
              className="primary-button"
              type="submit"
              disabled={this.state.saving || this.state.processMapLoading}
            >
              {this.ML('Create')}
            </button>
          </form>
        )}

        {this.state.loading ? (
          <p>{this.ML('Loading...')}</p>
        ) : (
          <div className="cj-table">
            <table className="table">
              <thead>
                <tr>
                  <th>{this.ML('Order')}</th>
                  <th>{this.ML('Product')}</th>
                  <th>{this.ML('Variant')}</th>
                  <th>{this.ML('Planned')}</th>
                  <th>{this.ML('Actual')}</th>
                  <th>{this.ML('Status')}</th>
                  <th>{this.ML('Production location')}</th>
                  <th>{this.ML('Destination')}</th>
                  <th>{this.ML('Due at')}</th>
                  <th>{this.ML('Ready at')}</th>
                  <th>{this.ML('Actions')}</th>
                </tr>
              </thead>
              <tbody>
                {this.state.orders.map((order) => (
                  <tr key={order.id}>
                    <td>{order.orderNumber}</td>
                    <td>{this.toString(order.product.name)}</td>
                    <td>{order.variantLabel}</td>
                    <td>{this.toFixed(order.plannedQuantity)}</td>
                    <td>
                      {order.actualQuantity == null
                        ? '-'
                        : this.toFixed(order.actualQuantity)}
                    </td>
                    <td>{order.status}</td>
                    <td>{order.location.name}</td>
                    <td>{order.destinationLocation?.name || '-'}</td>
                    <td>{order.dueAt ? this.toLocalDate(order.dueAt) : '-'}</td>
                    <td>
                      {order.readyAt ? this.toLocalDate(order.readyAt) : '-'}
                    </td>
                    <td>
                      {order.canManage ? (
                        <>
                          <select
                            aria-label={this.ML('Status')}
                            value={order.status}
                            onChange={(event) =>
                              void this.updateStatus(order, event.target.value)
                            }
                            disabled={this.state.saving}
                          >
                            {statuses.map((status) => (
                              <option key={status} value={status}>
                                {status}
                              </option>
                            ))}
                          </select>
                          <input
                            aria-label={this.ML('Actual quantity')}
                            type="number"
                            min="0"
                            step="0.001"
                            value={this.state.actualQuantity[order.id] || ''}
                            onChange={(event) =>
                              this.setState({
                                actualQuantity: {
                                  ...this.state.actualQuantity,
                                  [order.id]: event.target.value,
                                },
                              })
                            }
                          />
                          <button
                            type="button"
                            className="secondary-button"
                            onClick={() => void this.complete(order)}
                          >
                            {this.ML('Complete')}
                          </button>
                        </>
                      ) : (
                        '-'
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    );
  }
}
