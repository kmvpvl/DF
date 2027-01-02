import { type FormEvent } from 'react';
import Proto, { type IProtoProps, type IProtoState } from '../../proto';

const QUERY = `
  query ProcurementPlan($filter: ProcurementPlanFilterInput!) {
    procurementPlan(filter: $filter) {
      totalEstimatedCost
      warnings { code message orderId orderNumber productId }
      items {
        materialId materialName locationId selfProduced requiredConsumptionQty
        consumptionUnit toPurchaseQty purchaseUnit toPurchaseUnitsCeil
        unitPrice VAT estimatedCost
        sourceOrders { id orderNumber dueAt plannedQuantity requiredConsumptionQty }
      }
    }
  }
`;

interface SourceOrder {
  id: string;
  orderNumber: string;
  dueAt: string | null;
  plannedQuantity: number;
  requiredConsumptionQty: number;
}

interface PlanItem {
  materialId: string;
  materialName: string;
  locationId: string;
  selfProduced: boolean;
  requiredConsumptionQty: number;
  consumptionUnit: string;
  toPurchaseQty: number | null;
  purchaseUnit: string;
  toPurchaseUnitsCeil: number | null;
  unitPrice: number;
  VAT: number;
  estimatedCost: number | null;
  sourceOrders: SourceOrder[];
}

interface PlanWarning {
  code: string;
  message: string;
  orderId: string | null;
  orderNumber: string | null;
  productId: string | null;
}

interface State extends IProtoState {
  items: PlanItem[];
  warnings: PlanWarning[];
  totalEstimatedCost: number | null;
  dueFrom: string;
  dueTo: string;
  expandSubProducts: boolean;
  loading: boolean;
  error: string | null;
}

export default class StaffProcurement extends Proto<IProtoProps, State> {
  state: State = {
    items: [],
    warnings: [],
    totalEstimatedCost: null,
    dueFrom: '',
    dueTo: '',
    expandSubProducts: true,
    loading: false,
    error: null,
  };

  componentDidMount() {
    void this.load();
  }

  private load = async (event?: FormEvent) => {
    event?.preventDefault();
    const locationId = this.props.currentLocation;
    if (!locationId) {
      this.setState({ error: this.ML('Select a location to view procurement.') });
      return;
    }
    this.setState({ loading: true, error: null });
    try {
      const data = await this.gql<{
        procurementPlan: {
          items: PlanItem[];
          warnings: PlanWarning[];
          totalEstimatedCost: number | null;
        };
      }>(QUERY, {
        filter: {
          locationId,
          dueFrom: this.state.dueFrom || null,
          dueTo: this.state.dueTo || null,
          expandSubProducts: this.state.expandSubProducts,
        },
      });
      this.setState({
        items: data.procurementPlan.items,
        warnings: data.procurementPlan.warnings,
        totalEstimatedCost: data.procurementPlan.totalEstimatedCost,
        loading: false,
      });
    } catch (error) {
      this.setState({
        loading: false,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  };

  render() {
    return (
      <div className="section-inner tool-page-inner">
        <p className="section-label">{this.ML('Staff')}</p>
        <h1 className="section-title">{this.ML('Procurement plan')}</h1>
        {this.state.error && (
          <div className="notice error">{this.state.error}</div>
        )}

        <form className="movement-filters" onSubmit={this.load}>
          <label>
            <span>{this.ML('Due from')}</span>
            <input
              type="date"
              value={this.state.dueFrom}
              onChange={(event) =>
                this.setState({ dueFrom: event.target.value })
              }
            />
          </label>
          <label>
            <span>{this.ML('Due to')}</span>
            <input
              type="date"
              value={this.state.dueTo}
              onChange={(event) =>
                this.setState({ dueTo: event.target.value })
              }
            />
          </label>
          <label>
            <input
              type="checkbox"
              checked={this.state.expandSubProducts}
              onChange={(event) =>
                this.setState({ expandSubProducts: event.target.checked })
              }
            />
            {this.ML('Expand semi-finished products')}
          </label>
          <button
            className="primary-button"
            type="submit"
            disabled={this.state.loading}
          >
            {this.state.loading ? this.ML('Loading...') : this.ML('Show')}
          </button>
        </form>

        <p className="section-desc">
          {this.ML('Estimated purchasing total')}:{' '}
          {this.state.totalEstimatedCost === null
            ? this.ML('Incomplete')
            : this.toCurrency(this.state.totalEstimatedCost)}
        </p>

        {this.state.warnings.length > 0 && (
          <div className="notice error" role="status">
            <ul>
              {this.state.warnings.map((warning, index) => (
                <li key={`${warning.code}-${warning.orderId ?? ''}-${index}`}>
                  {warning.message}
                  {warning.orderNumber ? ` (${warning.orderNumber})` : ''}
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="cj-table">
          <table className="table">
            <thead>
              <tr>
                <th>{this.ML('Material')}</th>
                <th>{this.ML('Required')}</th>
                <th>{this.ML('Purchase quantity')}</th>
                <th>{this.ML('Purchase units')}</th>
                <th>{this.ML('Estimated cost')}</th>
                <th>{this.ML('Source orders')}</th>
              </tr>
            </thead>
            <tbody>
              {this.state.items.map((item) => (
                <tr key={`${item.locationId}-${item.materialId}`}>
                  <td>
                    {item.materialName}
                    {item.selfProduced ? ` (${this.ML('Self-produced')})` : ''}
                  </td>
                  <td>
                    {this.toFixed(item.requiredConsumptionQty)}{' '}
                    {item.consumptionUnit}
                  </td>
                  <td>
                    {item.toPurchaseQty === null
                      ? '-'
                      : `${this.toFixed(item.toPurchaseQty)} ${item.purchaseUnit}`}
                  </td>
                  <td>{item.toPurchaseUnitsCeil ?? '-'}</td>
                  <td>
                    {item.estimatedCost === null
                      ? '-'
                      : this.toCurrency(item.estimatedCost)}
                  </td>
                  <td>
                    {item.sourceOrders
                      .map(
                        (order) =>
                          `${order.orderNumber}: ${this.toFixed(order.requiredConsumptionQty)} ${item.consumptionUnit}`
                      )
                      .join(', ')}
                  </td>
                </tr>
              ))}
              {!this.state.loading && this.state.items.length === 0 && (
                <tr>
                  <td colSpan={6}>{this.ML('No procurement requirements.')}</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    );
  }
}
