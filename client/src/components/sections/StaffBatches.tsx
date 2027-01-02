import { IMLString } from '@df/types/mlstring';
import Proto, { IProtoProps, IProtoState } from '../../proto';
import { MLSTRING_FIELDS } from '../../types/gql';
import './StaffBatches.css';
import { IChapter } from '@df/types/chapter';

const INITIAL_QUERY = `
  query($fromDate: String, $toDate: String, $productId: ID) {
    products {
      id
      name ${MLSTRING_FIELDS}
      batchPrefix
      variants {
        id
        label ${MLSTRING_FIELDS}
        weight
        weightUnit
      }
      chapters
    }
    chapters {
      id
      name ${MLSTRING_FIELDS}
      description ${MLSTRING_FIELDS}
      sortOrder
    }
    storageConditions {
      id
      name
    }
    costSettings {
      productMainProcessMaps
    }
    batches(fromDate: $fromDate, toDate: $toDate, productId: $productId) {
      id
      number
      numberStr
      nettoWeight
      storageDurationDays
      processDeviations
      createdAt
      updatedAt
      product {
        id
        name ${MLSTRING_FIELDS}
        batchPrefix
      }
      storageCondition {
        id
        name
      }
      processMap {
        id
        name
        parameters {
          id
          name
          value
          unit
        }
      }
    }
  }
`;

const NEXT_BATCH_PREVIEW_QUERY = `
  query($productId: ID!) {
    nextBatchPreview(productId: $productId) {
      number
      numberStr
    }
  }
`;

const PROCESS_MAPS_QUERY = `
  query($productId: ID!) {
    processMaps(productId: $productId) {
      id
      name
      variantId
      rateOfLoss
      outcome
      parameters {
        id
        name
        value
        unit
      }
      ingredients {
        id
        amount
        unit
        product {
          id
          name ${MLSTRING_FIELDS}
        }
        material {
          id
          name
        }
      }
    }
  }
`;

const CREATE_BATCH_MUTATION = `
  mutation($input: CreateBatchInput!) {
    createBatch(input: $input) {
      id
      number
      numberStr
      samples {
        numberStr
      }
    }
  }
`;

const UPDATE_BATCH_MUTATION = `
  mutation($id: ID!, $input: UpdateBatchInput!) {
    updateBatch(id: $id, input: $input) {
      id
      updatedAt
    }
  }
`;

interface BatchProductOption {
  id: string;
  name: IMLString;
  batchPrefix: string;
  variants: {
    id: string;
    label: IMLString;
    weight: number;
    weightUnit: string;
  }[];
  chapters: string[];
}

interface StorageConditionOption {
  id: string;
  name: string;
}

interface BatchPreview {
  number: number;
  numberStr: string;
}

interface CreatedSampleInfo {
  numberStr: string;
}

interface ProcessParameterData {
  id: string;
  name: string;
  value: string;
  unit: string;
}

interface ProcessMapData {
  id: string;
  name: string;
  variantId: string | null;
  rateOfLoss: number;
  outcome: number;
  parameters: ProcessParameterData[];
  ingredients: {
    id: string;
    amount: number;
    unit: string;
    product: { id: string; name: string } | null;
    material: { id: string; name: string } | null;
  }[];
}

interface CalculatedIngredientLine {
  id: string;
  name: string;
  amount: number;
  unit: string;
}

interface StaffBatchData {
  id: string;
  number: number;
  numberStr: string;
  nettoWeight: number;
  storageDurationDays: number;
  processDeviations: string | null;
  createdAt: string;
  updatedAt: string;
  product: BatchProductOption;
  storageCondition: StorageConditionOption;
  processMap: ProcessMapData | null;
}

interface BatchForm {
  chapterId?: string;
  productId: string;
  variantId: string;
  nettoWeight: string;
  variantLabel?: string;
  storageDurationDays: string;
  storageConditionId: string;
  storageConditionName: string;
  processDeviations: string;
  processMapId: string;
  sampleCount: string;
}

interface StaffBatchesState extends IProtoState {
  products: BatchProductOption[];
  chapters: IChapter[];
  storageConditions: StorageConditionOption[];
  batches: StaffBatchData[];
  fromDate: string;
  toDate: string;
  productFilterId: string;
  loading: boolean;
  saving: boolean;
  previewLoading: boolean;
  error: string | null;
  notice: string | null;
  adding: boolean;
  editingBatch: StaffBatchData | null;
  nextBatchPreview: BatchPreview | null;
  form: BatchForm;
  processMaps: ProcessMapData[];
  processMapLoading: boolean;
  calculatedIngredients: CalculatedIngredientLine[];
  calculatedProcessMapName: string;
  calculatedInputWeight: number | null;
  calculatedRateOfLoss: number | null;
}

const INITIAL_FORM: BatchForm = {
  chapterId: '',
  productId: '',
  variantId: '',
  nettoWeight: '',
  storageDurationDays: '',
  storageConditionId: '',
  storageConditionName: '',
  processDeviations: '',
  processMapId: '',
  sampleCount: '0',
};

function getLocalDateInputValue(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function getDefaultBatchDateRange(): { fromDate: string; toDate: string } {
  const today = new Date();
  const from = new Date(today);
  from.setDate(from.getDate() - 6);
  return {
    fromDate: getLocalDateInputValue(from),
    toDate: getLocalDateInputValue(today),
  };
}

class StaffBatches extends Proto<IProtoProps, StaffBatchesState> {
  private defaultDateRange = getDefaultBatchDateRange();
  private defaultProcessMapByVariantId: Record<string, string> = {};

  state: StaffBatchesState = {
    products: [],
    chapters: [],
    storageConditions: [],
    batches: [],
    fromDate: this.defaultDateRange.fromDate,
    toDate: this.defaultDateRange.toDate,
    productFilterId: '',
    loading: false,
    saving: false,
    previewLoading: false,
    error: null,
    notice: null,
    adding: false,
    editingBatch: null,
    nextBatchPreview: null,
    form: { ...INITIAL_FORM },
    processMaps: [],
    processMapLoading: false,
    calculatedIngredients: [],
    calculatedProcessMapName: '',
    calculatedInputWeight: null,
    calculatedRateOfLoss: null,
  };

  componentDidMount() {
    void this.fetchData();
  }

  private fetchData = async () => {
    this.setState({ loading: true, error: null });

    try {
      const data = await this.gql<{
        products: BatchProductOption[];
        chapters: IChapter[];
        storageConditions: StorageConditionOption[];
        batches: StaffBatchData[];
        costSettings: { productMainProcessMaps: string };
      }>(INITIAL_QUERY, {
        fromDate: this.state.fromDate,
        toDate: this.state.toDate,
        productId: this.state.productFilterId || undefined,
      });
      this.setState({
        loading: false,
        products: (data.products as BatchProductOption[]).sort((a, b) =>
          (this.toString(a.name))
          .localeCompare(this.toString(b.name))
        ),
        chapters: data.chapters.sort((a, b)=>a.sortOrder - b.sortOrder),
        storageConditions: data.storageConditions as StorageConditionOption[],
        batches: data.batches as StaffBatchData[],
      });
      this.defaultProcessMapByVariantId = JSON.parse(
        data.costSettings.productMainProcessMaps || '{}'
      ) as Record<string, string>;
    } catch (error) {
      this.setState({ loading: false, error: String(error) });
    }
  };

  private loadNextBatchPreview = async (productId: string) => {
    if (!productId) {
      this.setState({ nextBatchPreview: null, previewLoading: false });
      return;
    }

    this.setState({
      previewLoading: true,
      error: null,
      nextBatchPreview: null,
    });
    try {
      const data = await this.gql<{ nextBatchPreview: BatchPreview }>(
        NEXT_BATCH_PREVIEW_QUERY,
        { productId }
      );
      this.setState({
        previewLoading: false,
        nextBatchPreview: data.nextBatchPreview,
      });
    } catch (error) {
      this.setState({ previewLoading: false, error: String(error) });
    }
  };

  private loadProcessMaps = async (productId: string) => {
    if (!productId) {
      this.setState({ processMaps: [], processMapLoading: false });
      return;
    }
    this.setState({ processMapLoading: true });
    try {
      const data = await this.gql<{ processMaps: ProcessMapData[] }>(
        PROCESS_MAPS_QUERY,
        { productId }
      );
      if (this.state.form.productId !== productId) {
        return;
      }
      const selectedMap = this.getDefaultProcessMap(
        this.state.form.variantId,
        data.processMaps
      );
      if (selectedMap) {
        this.setState({
          processMaps: data.processMaps,
          processMapLoading: false,
          form: {
            ...this.state.form,
            processMapId: selectedMap.id,
            nettoWeight: String(selectedMap.outcome),
          },
        });
      } else {
        this.setState({
          processMaps: data.processMaps,
          processMapLoading: false,
        });
      }
    } catch (error) {
      this.setState({ processMapLoading: false, error: String(error) });
    }
  };

  private openCreateForm = () => {
    this.setState({
      adding: true,
      editingBatch: null,
      nextBatchPreview: null,
      form: { ...INITIAL_FORM },
      error: null,
      notice: null,
      processMaps: [],
      calculatedIngredients: [],
      calculatedProcessMapName: '',
      calculatedInputWeight: null,
      calculatedRateOfLoss: null,
    });
  };

  private openEditForm = (batch: StaffBatchData) => {
    window.scrollTo({
      top: 0,
      behavior: 'smooth',
    });
    this.setState({
      adding: false,
      editingBatch: batch,
      nextBatchPreview: null,
      error: null,
      notice: null,
      processMaps: [],
      calculatedIngredients: [],
      calculatedProcessMapName: '',
      calculatedInputWeight: null,
      calculatedRateOfLoss: null,
      form: {
        productId: batch.product.id,
        variantId: '',
        nettoWeight: String(batch.nettoWeight),
        storageDurationDays: String(batch.storageDurationDays),
        storageConditionId: batch.storageCondition.id,
        storageConditionName: '',
        processDeviations: batch.processDeviations ?? '',
        processMapId: batch.processMap?.id ?? '',
        sampleCount: '0',
      },
    });
    void this.loadProcessMaps(batch.product.id);
  };

  private closeForm = () => {
    this.setState({
      adding: false,
      editingBatch: null,
      nextBatchPreview: null,
      form: { ...INITIAL_FORM },
      processMaps: [],
      calculatedIngredients: [],
      calculatedProcessMapName: '',
      calculatedInputWeight: null,
      calculatedRateOfLoss: null,
    });
  };

  private handleCreateProductChange = (productId: string) => {
    this.setState((prevState) => ({
      form: {
        ...prevState.form,
        productId,
        variantId: '',
        variantLabel: '',
        processMapId: '',
      },
      calculatedIngredients: [],
      calculatedProcessMapName: '',
      calculatedInputWeight: null,
      calculatedRateOfLoss: null,
    }), () => {
      void Promise.all([
        this.loadNextBatchPreview(productId),
        this.loadProcessMaps(productId),
      ]);
    });
  };

  private getDefaultProcessMap = (
    variantId: string,
    processMaps = this.state.processMaps
  ) =>
    processMaps.find(
      (processMap) =>
        processMap.variantId === variantId &&
        this.defaultProcessMapByVariantId[variantId] === processMap.id
    );

  private calculateIngredientsForBatch = () => {
    const { form, processMaps } = this.state;

    const nettoWeight = Number.parseFloat(form.nettoWeight);
    if (!Number.isFinite(nettoWeight) || nettoWeight <= 0) {
      this.setState({
        error: 'Enter a valid netto weight before calculating ingredients.',
      });
      return;
    }

    if (!form.productId) {
      this.setState({
        error: 'Select a product before calculating ingredients.',
      });
      return;
    }

    if (processMaps.length === 0) {
      this.setState({
        error: 'No process maps available for the selected product.',
      });
      return;
    }

    const selectedMapId = form.processMapId;
    const selectedMap = processMaps.find((pm) => pm.id === selectedMapId);
    if (!selectedMap) {
      this.setState({
        error: 'Choose a process map for this batch.',
      });
      return;
    }

    const ingredientAmountSum = selectedMap.outcome;
    /*ingredients.reduce((sum, ingredient) => {
      const amount = Number(ingredient.amount);
      return Number.isFinite(amount) && amount > 0 ? sum + amount : sum;
    }, 0);*/

    if (!Number.isFinite(ingredientAmountSum) || ingredientAmountSum <= 0) {
      this.setState({
        error: 'Selected process map has no valid ingredient proportions.',
      });
      return;
    }

    const mapRateOfLoss = Number(selectedMap.rateOfLoss);
    const effectiveRateOfLoss =
      Number.isFinite(mapRateOfLoss) &&
      mapRateOfLoss >= 0 &&
      mapRateOfLoss < 100
        ? mapRateOfLoss
        : 0;
    const requiredInputWeight = nettoWeight / (1 - effectiveRateOfLoss / 100);

    const calculatedIngredients = selectedMap.ingredients
      .map((ingredient) => {
        const amount = Number(ingredient.amount);
        if (!Number.isFinite(amount) || amount <= 0) {
          return null;
        }
        const proportion = requiredInputWeight / selectedMap.outcome;
        return {
          id: ingredient.id,
          name:
            ingredient.product?.name ??
            ingredient.material?.name ??
            'Unknown ingredient',
          amount: amount * proportion,
          unit: ingredient.unit,
        };
      })
      .filter(
        (ingredient): ingredient is CalculatedIngredientLine =>
          ingredient !== null
      );

    this.setState({
      error: null,
      calculatedIngredients,
      calculatedProcessMapName: selectedMap.name,
      calculatedInputWeight: requiredInputWeight,
      calculatedRateOfLoss: effectiveRateOfLoss,
    });
  };

  private renderCalculatedIngredients() {
    const {
      calculatedIngredients,
      calculatedProcessMapName,
      calculatedInputWeight,
      calculatedRateOfLoss,
      form,
    } = this.state;

    if (calculatedIngredients.length === 0) {
      return null;
    }

    const nettoWeight = Number.parseFloat(form.nettoWeight);

    return (
      <div className="batch-preview-box batch-ingredients-box">
        <strong>Ingredients calculation</strong>
        <div>Process map: {calculatedProcessMapName}</div>
        <div>
          Netto weight target:{' '}
          {Number.isFinite(nettoWeight)
            ? this.toFixed(nettoWeight)
            : form.nettoWeight}
        </div>
        <div>Rate of loss: {this.toInteger(calculatedRateOfLoss ?? 0)}%</div>
        <div>
          Required total input: {this.toFixed(calculatedInputWeight ?? 0)}
        </div>
        <ul className="batch-ingredients-list">
          {calculatedIngredients.map((ingredient) => (
            <li key={ingredient.id}>
              {this.toString(ingredient.name)}: {this.toCurrency(ingredient.amount)}{' '}
              {ingredient.unit}
            </li>
          ))}
        </ul>
      </div>
    );
  }

  private saveBatch = async () => {
    const { adding, editingBatch, form } = this.state;
    const nettoWeight = Number.parseFloat(form.nettoWeight);
    const storageDurationDays = Number.parseInt(form.storageDurationDays, 10);
    const sampleCount = Number.parseInt(form.sampleCount, 10);

    if (
      (adding && !form.productId) ||
      !Number.isFinite(nettoWeight) ||
      nettoWeight <= 0 ||
      !Number.isInteger(storageDurationDays) ||
      storageDurationDays < 0 ||
      (adding && (!Number.isInteger(sampleCount) || sampleCount < 0)) ||
      (!form.storageConditionId.trim() && !form.storageConditionName.trim())
    ) {
      this.setState({
        error:
          'Choose a product, enter valid weight/storage duration/sample count, and select or enter a storage condition.',
      });
      return;
    }

    this.setState({ saving: true, error: null, notice: null });

    try {
      if (adding) {
        const data = await this.gql<{ createBatch: StaffBatchData }>(
          CREATE_BATCH_MUTATION,
          {
            input: {
              productId: form.productId,
              variantLabel: form.variantLabel,
              nettoWeight,
              storageDurationDays,
              storageConditionId: form.storageConditionId.trim() || null,
              storageConditionName: form.storageConditionName.trim() || null,
              processDeviations: form.processDeviations.trim() || null,
              processMapId: form.processMapId.trim() || null,
              sampleCount,
            },
          }
        );

        const createdBatch = data.createBatch as {
          samples?: CreatedSampleInfo[];
        };
        const createdSampleNumbers = (createdBatch.samples ?? []).map(
          (sample) => sample.numberStr
        );

        await this.fetchData();
        this.setState({
          saving: false,
          adding: false,
          editingBatch: null,
          nextBatchPreview: null,
          form: { ...INITIAL_FORM },
          notice:
            createdSampleNumbers.length > 0
              ? `Batch created. Samples: ${createdSampleNumbers.join(', ')}`
              : 'Batch created. No samples created.',
        });
        return;
      } else if (editingBatch) {
        await this.gql(UPDATE_BATCH_MUTATION, {
          id: editingBatch.id,
          input: {
            nettoWeight,
            storageDurationDays,
            storageConditionId: form.storageConditionId.trim() || null,
            storageConditionName: form.storageConditionName.trim() || null,
            processDeviations: form.processDeviations.trim() || null,
            processMapId: form.processMapId.trim() || null,
          },
        });
      }

      await this.fetchData();
      this.setState({
        saving: false,
        adding: false,
        editingBatch: null,
        nextBatchPreview: null,
        form: { ...INITIAL_FORM },
        notice: adding ? 'Batch created.' : 'Batch updated.',
      });
    } catch (error) {
      this.setState({ saving: false, error: String(error) });
    }
  };

  private renderBatchPreview() {
    const { form, nextBatchPreview, previewLoading } = this.state;
    if (!form.productId) {
      return (
        <div className="batch-preview-box">
          Choose a product to generate the next batch number.
        </div>
      );
    }

    if (previewLoading) {
      return (
        <div className="batch-preview-box">Generating next batch number...</div>
      );
    }

    if (!nextBatchPreview) {
      return null;
    }

    return (
      <div className="batch-preview-box">
        <strong>Next batch:</strong> {nextBatchPreview.numberStr}
      </div>
    );
  }

  render() {
    const {
      products,
      storageConditions,
      batches,
      loading,
      saving,
      error,
      notice,
      adding,
      editingBatch,
      form,
      processMaps,
      processMapLoading,
      calculatedIngredients,
    } = this.state;

    const product = this.state.products.find((p) => p.id === form.productId);

    return (
      <div className="cleaning-journal">
        <div className="cj-header">
          <p className="section-label">Batches</p>
          <h1 className="section-title cj-title">Batches</h1>
        </div>

        <div className="cj-panel">
          <div className="cj-panel-header">
            <h2 className="cj-panel-title">Batch list</h2>
            {!adding && !editingBatch && (
              <button
                className="btn-primary cj-add-btn"
                onClick={this.openCreateForm}
              >
                + Add batch
              </button>
            )}
          </div>

          {error && <div className="cj-error">{error}</div>}
          {notice && <div className="cj-success">{notice}</div>}

          {!adding && !editingBatch && (
            <div className="batch-filters">
              <label className="cj-label">
                From
                <input
                  className="cj-input material-input"
                  type="date"
                  value={this.state.fromDate}
                  max={this.state.toDate || undefined}
                  required
                  onChange={(event) =>
                    this.setState({ fromDate: event.target.value })
                  }
                />
              </label>
              <label className="cj-label">
                To
                <input
                  className="cj-input material-input"
                  type="date"
                  value={this.state.toDate}
                  min={this.state.fromDate || undefined}
                  required
                  onChange={(event) =>
                    this.setState({ toDate: event.target.value })
                  }
                />
              </label>
              <label className="cj-label">
                Product
                <select
                  className="cj-select batch-select"
                  value={this.state.productFilterId}
                  onChange={(event) =>
                    this.setState({ productFilterId: event.target.value })
                  }
                >
                  <option value="">All products</option>
                  {products.map((option) => (
                    <option key={option.id} value={option.id}>
                      {this.toString(option.name)}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                className="btn-primary"
                onClick={() => void this.fetchData()}
                disabled={loading || !this.state.fromDate || !this.state.toDate}
              >
                Filter
              </button>
            </div>
          )}

          {(adding || editingBatch) && (
            <form
              className="material-form batch-edit-form"
              onSubmit={(event) => {
                event.preventDefault();
                void this.saveBatch();
              }}
            >
              {adding ? (
                <section className="batch-form-section">
                  <div className="batch-section-heading">
                    <h3>Product and variant</h3>
                    <p>
                      Select the product and, if needed, a specific variant.
                    </p>
                  </div>
                  <div className="batch-product-grid-3">
                    <label className="cj-label">
                      Chapter
                      <select
                        className="cj-select batch-select"
                        onChange={event=>this.setState({form: {...form, chapterId: event.currentTarget.value}})}
                      >
                        <option value="">Choose chapter...</option>
                        {this.state.chapters.map(chapter=>(
                          <option key={chapter.id} value={chapter.id}>{this.toString(chapter.name)}</option>
                        ))}
                      </select>
                    </label>
                    <label className="cj-label">
                      Product
                      <select
                        className="cj-select batch-select"
                        value={form.productId}
                        onChange={(event) => {
                          void this.handleCreateProductChange(
                            event.target.value
                          );
                        }}
                        required
                      >
                        <option value="">Select product</option>
                        {products.filter(product=>!form.chapterId || product.chapters.includes(form.chapterId)).map((product) => (
                          <option key={product.id} value={product.id}>
                            {this.toString(product.name)} ({product.batchPrefix}
                            )
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="cj-label">
                      Variant
                      <select
                        required
                        className="cj-select batch-select"
                        value={form.variantId}
                        disabled={processMapLoading}
                        onChange={(event) => {
                          const variantId = event.currentTarget.value;
                          const variant = product?.variants.find(
                            (item) => item.id === variantId
                          );
                          const defaultMap =
                            this.getDefaultProcessMap(variantId);
                          this.setState({
                            form: {
                              ...form,
                              variantId,
                              variantLabel: variant
                                ? typeof variant.label === 'string'
                                  ? variant.label
                                  : variant.label.default
                                : '',
                              ...(defaultMap
                                ? {
                                    processMapId: defaultMap.id,
                                    nettoWeight: String(defaultMap.outcome),
                                  }
                                : { processMapId: '' }),
                            },
                          });
                        }}
                      >
                        <option value="">Select variant</option>
                        {product ? (
                          product.variants.map((v) => (
                            <option
                              key={v.id}
                              value={v.id}
                            >
                              {`${this.toString(v.label)} - ${v.weight}${v.weightUnit}`}
                            </option>
                          ))
                        ) : (
                          <></>
                        )}
                      </select>
                    </label>
                  </div>
                  {this.renderBatchPreview()}
                </section>
              ) : (
                <section className="batch-form-section">
                  <div className="batch-section-heading">
                    <h3>Batch details</h3>
                    <p>The product and batch number cannot be changed here.</p>
                  </div>
                  <div className="batch-preview-box batch-edit-identity">
                    <div>
                      <span>Product</span>
                      <strong>
                        {`${this.toString(editingBatch?.product.name)} (${editingBatch?.product.batchPrefix})`}
                      </strong>
                    </div>
                    <div>
                      <span>Batch number</span>
                      <strong>{editingBatch?.numberStr}</strong>
                    </div>
                  </div>
                </section>
              )}

              <section className="batch-form-section">
                <div className="batch-section-heading">
                  <h3>Production details</h3>
                  <p>Process map, finished weight and storage duration.</p>
                </div>
                <div className="batch-production-grid">
                  {form.productId && (
                    <div className="cj-label">
                      <span>Process map</span>
                      <div
                        style={{
                          display: 'flex',
                          gap: '8px',
                          alignItems: 'center',
                          marginTop: '4px',
                        }}
                      >
                        <select
                          aria-label="Process map"
                          className="cj-select batch-select"
                          value={form.processMapId}
                          disabled={processMapLoading}
                          onChange={(event) =>
                            this.setState({
                              form: {
                                ...form,
                                processMapId: event.target.value,
                              },
                              calculatedIngredients: [],
                              calculatedProcessMapName: '',
                              calculatedInputWeight: null,
                              calculatedRateOfLoss: null,
                            })
                          }
                        >
                          <option value="">None</option>
                          {processMaps.map((pm) => (
                            <option key={pm.id} value={pm.id}>
                              {pm.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  )}
                  <label className="cj-label">
                    Netto weight
                    <input
                      className="cj-input material-input"
                      type="number"
                      step="1"
                      value={form.nettoWeight}
                      onChange={(event) =>
                        this.setState({
                          form: { ...form, nettoWeight: event.target.value },
                          calculatedIngredients: [],
                          calculatedProcessMapName: '',
                          calculatedInputWeight: null,
                          calculatedRateOfLoss: null,
                        })
                      }
                      required
                    />
                    {adding && (
                      <button
                        type="button"
                        className="btn-outline"
                        style={{ marginTop: '8px' }}
                        onClick={this.calculateIngredientsForBatch}
                      >
                        Calculate ingredients
                      </button>
                    )}
                  </label>

                  <label className="cj-label">
                    Storage duration (days)
                    <input
                      className="cj-input material-input"
                      type="number"
                      step="1"
                      min="0"
                      value={form.storageDurationDays}
                      onChange={(event) =>
                        this.setState({
                          form: {
                            ...form,
                            storageDurationDays: event.target.value,
                          },
                        })
                      }
                      required
                    />
                  </label>

                  {adding && (
                    <label className="cj-label">
                      New samples count
                      <input
                        className="cj-input material-input"
                        type="number"
                        step="1"
                        min="0"
                        value={form.sampleCount}
                        onChange={(event) =>
                          this.setState({
                            form: { ...form, sampleCount: event.target.value },
                          })
                        }
                        required
                      />
                    </label>
                  )}
                </div>
                {adding && calculatedIngredients.length > 0
                  ? this.renderCalculatedIngredients()
                  : null}
              </section>

              <section className="batch-form-section">
                <div className="batch-section-heading">
                  <h3>Storage and notes</h3>
                  <p>Choose the storage condition and record deviations.</p>
                </div>
                <div className="batch-storage-grid">
                  <label className="cj-label">
                    Storage condition
                    <select
                      className="cj-select batch-select"
                      value={form.storageConditionId}
                      onChange={(event) =>
                        this.setState({
                          form: {
                            ...form,
                            storageConditionId: event.target.value,
                            storageConditionName: event.target.value
                              ? ''
                              : form.storageConditionName,
                          },
                        })
                      }
                    >
                      <option value="">Enter manually</option>
                      {storageConditions.map((condition) => (
                        <option key={condition.id} value={condition.id}>
                          {condition.name}
                        </option>
                      ))}
                    </select>
                  </label>

                  {!form.storageConditionId && (
                    <label className="cj-label">
                      New storage condition
                      <input
                        className="cj-input batch-input-wide"
                        type="text"
                        value={form.storageConditionName}
                        onChange={(event) =>
                          this.setState({
                            form: {
                              ...form,
                              storageConditionName: event.target.value,
                            },
                          })
                        }
                        placeholder="Enter storage condition name"
                      />
                    </label>
                  )}
                  <label className="cj-label batch-deviations-field">
                    Process deviations
                    <textarea
                      className="cj-input material-textarea"
                      value={form.processDeviations}
                      onChange={(event) =>
                        this.setState({
                          form: {
                            ...form,
                            processDeviations: event.target.value,
                          },
                        })
                      }
                    />
                  </label>
                </div>
              </section>

              <div className="material-actions batch-form-actions">
                <button type="submit" className="btn-primary" disabled={saving}>
                  {saving
                    ? 'Saving...'
                    : adding
                      ? 'Create batch'
                      : 'Update batch'}
                </button>
                <button
                  type="button"
                  className="btn-outline"
                  onClick={this.closeForm}
                >
                  Cancel
                </button>
              </div>
            </form>
          )}

          {loading ? (
            <p className="cj-loading">Loading...</p>
          ) : (
            <table className="cj-table material-table">
              <thead>
                <tr>
                  <th>Batch</th>
                  <th>Product</th>
                  <th>Netto</th>
                  <th>Storage</th>
                  <th>Condition</th>
                  <th>Process map</th>
                  <th>Created</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {batches.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="cj-empty">
                      No batches found for the selected filters.
                    </td>
                  </tr>
                ) : (
                  batches.map((batch) => (
                    <tr key={batch.id}>
                      <td>
                        <strong>{batch.numberStr}</strong>
                        {batch.processDeviations ? (
                          <div className="material-description">
                            {batch.processDeviations}
                          </div>
                        ) : null}
                      </td>
                      <td>{this.toString(batch.product.name)}</td>
                      <td>{batch.nettoWeight}</td>
                      <td>{batch.storageDurationDays} d</td>
                      <td>{batch.storageCondition.name}</td>
                      <td>
                        {batch.processMap ? (
                          <span
                            title={batch.processMap.parameters
                              .map((p) => `${p.name}: ${p.value} ${p.unit}`)
                              .join('\n')}
                          >
                            {batch.processMap.name}
                          </span>
                        ) : (
                          <span className="cj-empty">—</span>
                        )}
                      </td>
                      <td>{this.toLocalDate(batch.createdAt)}</td>
                      <td className="cj-row-actions">
                        <button
                          className="cj-btn-sm"
                          onClick={() => this.openEditForm(batch)}
                        >
                          Edit
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}
        </div>
      </div>
    );
  }
}

export default StaffBatches;
