import { type ChangeEvent, type FormEvent } from 'react';
import Proto, { type IProtoProps, type IProtoState } from '../../proto';
import { MLSTRING_FIELDS } from '../../types/gql';
import type { IReorderPoint, IProductionProduct } from '@df/types/production';

const QUERY = `
  query($locationId: ID) {
    reorderPoints(locationId: $locationId) {
      id locationId location { id name } productId product { id name ${MLSTRING_FIELDS} variants { id label ${MLSTRING_FIELDS} weight weightUnit } }
      variantId variantLabel minQuantity targetQuantity minOrderQuantity leadTimeHours isActive
      availableQuantity activeProductionQuantity needsReplenishment createdAt updatedAt
    }
    products { id name ${MLSTRING_FIELDS} variants { id label ${MLSTRING_FIELDS} weight weightUnit } }
  }
`;

const UPSERT = `
  mutation($input: UpsertReorderPointInput!) {
    upsertReorderPoint(input: $input) { id }
  }
`;

const DELETE = `
  mutation($id: ID!) { deleteReorderPoint(id: $id) }
`;

interface State extends IProtoState {
  points: IReorderPoint[];
  products: IProductionProduct[];
  loading: boolean;
  saving: boolean;
  error: string | null;
  notice: string | null;
  productId: string;
  variantId: string;
  variantLabel: string;
  minQuantity: string;
  targetQuantity: string;
  minOrderQuantity: string;
  leadTimeHours: string;
  isActive: boolean;
  editingId: string | null;
}

export default class StaffReorderPoints extends Proto<IProtoProps, State> {
  state: State = {
    points: [],
    products: [],
    loading: false,
    saving: false,
    error: null,
    notice: null,
    productId: '',
    variantId: '',
    variantLabel: '',
    minQuantity: '',
    targetQuantity: '',
    minOrderQuantity: '',
    leadTimeHours: '',
    isActive: true,
    editingId: null,
  };

  componentDidMount() {
    void this.load();
  }

  private load = async () => {
    this.setState({ loading: true, error: null });
    try {
      const data = await this.gql<{
        reorderPoints: IReorderPoint[];
        products: IProductionProduct[];
      }>(QUERY, {
        locationId: this.props.currentLocation || undefined,
      });
      this.setState({
        loading: false,
        points: data.reorderPoints,
        products: data.products,
      });
    } catch (error) {
      this.setState({
        loading: false,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  };

  private resetForm = () =>
    this.setState({
      productId: '',
      variantId: '',
      variantLabel: '',
      minQuantity: '',
      targetQuantity: '',
      minOrderQuantity: '',
      leadTimeHours: '',
      isActive: true,
      editingId: null,
    });

  private save = async (event: FormEvent) => {
    event.preventDefault();
    const minQuantity = Number(this.state.minQuantity);
    if (
      !this.state.productId ||
      !this.state.variantId ||
      !Number.isFinite(minQuantity) ||
      minQuantity < 0
    ) {
      this.setState({
        error: this.ML('Choose a product, variant and minimum quantity.'),
      });
      return;
    }
    this.setState({ saving: true, error: null, notice: null });
    try {
      await this.gql(UPSERT, {
        input: {
          id: this.state.editingId,
          locationId: this.props.currentLocation,
          productId: this.state.productId,
          variantId: this.state.variantId,
          variantLabel: this.state.variantLabel,
          minQuantity,
          targetQuantity: this.state.targetQuantity
            ? Number(this.state.targetQuantity)
            : null,
          minOrderQuantity: this.state.minOrderQuantity
            ? Number(this.state.minOrderQuantity)
            : null,
          leadTimeHours: this.state.leadTimeHours
            ? Number(this.state.leadTimeHours)
            : null,
          isActive: this.state.isActive,
        },
      });
      this.resetForm();
      this.setState({ saving: false, notice: this.ML('Reorder point saved.') });
      await this.load();
    } catch (error) {
      this.setState({
        saving: false,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  };

  private edit = (point: IReorderPoint) => {
    this.setState({
      editingId: point.id,
      productId: point.productId,
      variantId: point.variantId ?? '',
      variantLabel: point.variantLabel,
      minQuantity: String(point.minQuantity),
      targetQuantity:
        point.targetQuantity == null ? '' : String(point.targetQuantity),
      minOrderQuantity:
        point.minOrderQuantity == null ? '' : String(point.minOrderQuantity),
      leadTimeHours:
        point.leadTimeHours == null ? '' : String(point.leadTimeHours),
      isActive: point.isActive,
    });
  };

  private remove = async (id: string) => {
    this.setState({ saving: true, error: null, notice: null });
    try {
      await this.gql(DELETE, { id });
      this.setState({
        saving: false,
        notice: this.ML('Reorder point deleted.'),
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
    return (
      <div className="section-inner tool-page-inner">
        <p className="section-label">{this.ML('Staff')}</p>
        <h1 className="section-title">{this.ML('Reorder points')}</h1>
        {this.state.error && (
          <div className="notice error">{this.state.error}</div>
        )}
        {this.state.notice && (
          <div className="notice success">{this.state.notice}</div>
        )}

        <form className="movement-create-form" onSubmit={this.save}>
          <label>
            <span>{this.ML('Product')}</span>
            <select
              value={this.state.productId}
              onChange={(event) =>
                this.setState({
                  productId: event.target.value,
                  variantId: '',
                  variantLabel: '',
                })
              }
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
            <span>{this.ML('Minimum quantity')}</span>
            <input
              type="number"
              min="0"
              step="0.001"
              value={this.state.minQuantity}
              onChange={(event: ChangeEvent<HTMLInputElement>) =>
                this.setState({ minQuantity: event.target.value })
              }
            />
          </label>
          <label>
            <span>{this.ML('Target quantity')}</span>
            <input
              type="number"
              min="0"
              step="0.001"
              value={this.state.targetQuantity}
              onChange={(event) =>
                this.setState({ targetQuantity: event.target.value })
              }
            />
          </label>
          <label>
            <span>{this.ML('Minimum order quantity')}</span>
            <input
              type="number"
              min="0"
              step="0.001"
              value={this.state.minOrderQuantity}
              onChange={(event) =>
                this.setState({ minOrderQuantity: event.target.value })
              }
            />
          </label>
          <label>
            <span>{this.ML('Lead time, hours')}</span>
            <input
              type="number"
              min="0"
              step="1"
              value={this.state.leadTimeHours}
              onChange={(event) =>
                this.setState({ leadTimeHours: event.target.value })
              }
            />
          </label>
          <label>
            <span>{this.ML('Active')}</span>
            <input
              type="checkbox"
              checked={this.state.isActive}
              onChange={(event) =>
                this.setState({ isActive: event.target.checked })
              }
            />
          </label>
          <button
            className="primary-button"
            type="submit"
            disabled={this.state.saving}
          >
            {this.state.editingId ? this.ML('Save') : this.ML('Create')}
          </button>
          {this.state.editingId && (
            <button
              className="secondary-button"
              type="button"
              onClick={this.resetForm}
            >
              {this.ML('Cancel')}
            </button>
          )}
        </form>

        {this.state.loading ? (
          <p>{this.ML('Loading...')}</p>
        ) : (
          <div className="cj-table">
            <table className="table">
              <thead>
                <tr>
                  <th>{this.ML('Location')}</th>
                  <th>{this.ML('Product')}</th>
                  <th>{this.ML('Variant')}</th>
                  <th>{this.ML('Minimum')}</th>
                  <th>{this.ML('Target')}</th>
                  <th>{this.ML('Available')}</th>
                  <th>{this.ML('Active production')}</th>
                  <th>{this.ML('Status')}</th>
                  <th>{this.ML('Actions')}</th>
                </tr>
              </thead>
              <tbody>
                {this.state.points.map((point) => (
                  <tr key={point.id}>
                    <td>{point.location.name}</td>
                    <td>{this.toString(point.product.name)}</td>
                    <td>{point.variantLabel}</td>
                    <td>{this.toFixed(point.minQuantity)}</td>
                    <td>
                      {point.targetQuantity == null
                        ? '-'
                        : this.toFixed(point.targetQuantity)}
                    </td>
                    <td>{this.toFixed(point.availableQuantity)}</td>
                    <td>{this.toFixed(point.activeProductionQuantity)}</td>
                    <td>
                      {point.isActive
                        ? point.needsReplenishment
                          ? this.ML('Replenishment needed')
                          : this.ML('Active')
                        : this.ML('Inactive')}
                    </td>
                    <td>
                      <button
                        type="button"
                        className="secondary-button"
                        onClick={() => this.edit(point)}
                      >
                        {this.ML('Edit')}
                      </button>{' '}
                      <button
                        type="button"
                        className="secondary-button"
                        onClick={() => void this.remove(point.id)}
                      >
                        {this.ML('Delete')}
                      </button>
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
