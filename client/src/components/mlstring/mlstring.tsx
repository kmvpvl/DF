import { IMLString } from '@df/types/mlstring';
import { MLString } from '../../mlstring';
import './mlstring.css';
import React, { RefObject } from 'react';

export enum ViewModeCode {
  compact = 'compact',
  normal = 'normal',
  maximized = 'maximized',
}

export interface IMLStringEditorProps {
  defaultValue?: IMLString;
  caption?: string;
  onChange?: (newMLString: IMLString) => void;
  className?: string;
  viewMode?: ViewModeCode;
  lines?: number;
}

export interface IMLStringEditorState {
  value: IMLString;
  viewMode: ViewModeCode;
  curLanguageIndex?: string;
  lines: number;
  valueVersion: number;
  clipboardError?: string;
}

function isIMLString(value: unknown): value is IMLString {
  if (typeof value === 'string') return true;
  if (
    typeof value !== 'object' ||
    value === null ||
    Array.isArray(value) ||
    !('default' in value) ||
    !('ts' in value) ||
    typeof value.default !== 'string' ||
    typeof value.ts !== 'object' ||
    value.ts === null ||
    Array.isArray(value.ts)
  ) {
    return false;
  }
  return Object.values(value.ts).every(
    (translation) => typeof translation === 'string'
  );
}

export default class MLStringEditor extends React.Component<
  IMLStringEditorProps,
  IMLStringEditorState
> {
  state: IMLStringEditorState = {
    value: this.props.defaultValue !== undefined ? this.props.defaultValue : '',
    viewMode:
      this.props.viewMode !== undefined
        ? this.props.viewMode
        : ViewModeCode.compact,
    curLanguageIndex: undefined,
    lines: this.props.lines !== undefined ? this.props.lines : 1,
    valueVersion: 0,
  };
  compactEditRef?: RefObject<HTMLTextAreaElement> = React.createRef();
  compactNewLangRef?: RefObject<HTMLSelectElement> = React.createRef();
  componentDidUpdate(
    _: Readonly<IMLStringEditorProps>,
    __: Readonly<IMLStringEditorState>,
    ___?: any
  ): void {
    if (this.state.viewMode === ViewModeCode.compact) {
      if (
        typeof this.state.value === 'object' &&
        new MLString(this.state.value).entries.filter((el) => el[0] === '')
          .length > 0
      ) {
        this.compactNewLangRef?.current?.focus();
      }
    }
  }
  get value(): IMLString {
    return typeof this.state.value === 'string'?{default:this.state.value, ts:{}}:this.state.value;
  }
  get languages(): Array<string> {
    return (
      import.meta.env.VITE_LANGUAGES !== undefined
        ? import.meta.env.VITE_LANGUAGES
        : 'en,ru,sr'
    ).split(',');
  }
  private copyValueToClipboard = async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(this.state.value));
      this.setState({ clipboardError: undefined });
    } catch (error) {
      console.error('Failed to copy multilingual string JSON:', error);
      this.setState({ clipboardError: 'Could not copy JSON to the clipboard.' });
    }
  };

  private pasteValueFromClipboard = async () => {
    let text: string;
    try {
      text = await navigator.clipboard.readText();
    } catch (error) {
      console.error('Failed to read multilingual string JSON:', error);
      this.setState({ clipboardError: 'Could not read the clipboard.' });
      return;
    }

    let value: unknown;
    try {
      value = JSON.parse(text);
    } catch {
      this.setState({ clipboardError: 'Clipboard content is not valid JSON.' });
      return;
    }

    if (!isIMLString(value)) {
      this.setState({
        clipboardError: 'Clipboard JSON is not a valid IMLString.',
      });
      return;
    }

    this.setState(
      (state) => ({
        value,
        curLanguageIndex: undefined,
        valueVersion: state.valueVersion + 1,
        clipboardError: undefined,
      }),
      () => this.props.onChange?.(value)
    );
  };

  private renderJsonTools(): React.ReactNode {
    return (
        this.state.clipboardError === undefined?
        <div className="mlstring-editor-json-tools">
          <span onClick={this.copyValueToClipboard}>
            📤
          </span>
          <span onClick={this.pasteValueFromClipboard}>
            📥
          </span>
        </div>
        :(
          <div 
            className="mlstring-editor-json-error" 
            role="alert"
            onClick={()=>this.setState({clipboardError: undefined})}
          >
            {this.state.clipboardError}
          </div>
        )
    );
  }

  renderCompact(): React.ReactNode {
    const ret = (
      <div className="mlstring-editor-compact">
        <span>{this.props.caption}</span>
        {this.renderJsonTools()}
        <span>
          {typeof this.state.value !== 'string' ? (
            <span
              onClick={(_) => {
                this.setState({ ...this.state, curLanguageIndex: undefined });
              }}
              className={
                this.state.curLanguageIndex === undefined ? 'selected' : ''
              }
            >
              default
            </span>
          ) : (
            <></>
          )}
          {typeof this.state.value !== 'string' ? (
            Object.entries(this.state.value.ts).map((v, idx) => {
              if (this.state.curLanguageIndex === v[0] || v[0] === '')
                return (
                  <select
                    key={`sel_${idx}`}
                    ref={this.compactNewLangRef}
                    defaultValue={v[0]}
                    onChange={(event) => {
                      const nState: IMLStringEditorState = this.state;
                      delete (nState.value as any).ts[
                        this.state.curLanguageIndex!
                      ];
                      (nState.value as any).ts[event.currentTarget.value] = '';
                      nState.curLanguageIndex = event.currentTarget.value;
                      this.setState(nState, ()=> {
                        this.compactEditRef?.current?.focus();
                      });
                      if (this.props.onChange !== undefined)
                        this.props.onChange(this.state.value);
                    }}
                  >
                    <option key={-1}></option>
                    {this.languages.map((v, i) => (
                      <option key={i} value={v}>
                        {v}
                      </option>
                    ))}
                  </select>
                );
              else
                return (
                  <span
                    data-idx={idx}
                    key={idx}
                    onClick={(event) => {
                      const idx_str =
                        event.currentTarget.getAttribute('data-idx');
                      if (idx_str)
                        this.setState({
                          ...this.state,
                          curLanguageIndex: v[0],
                        });
                    }}
                  >
                    {v[0]}
                  </span>
                );
            })
          ) : (
            <></>
          )}
          <label>|</label>
          <span onClick={this.addNewLanguage.bind(this)}>+</span>
          {this.state.curLanguageIndex !== undefined ? (
            <span
              onClick={(_) => {
                const nState = this.state;
                delete (nState.value as any).ts[this.state.curLanguageIndex!];
                nState.curLanguageIndex = undefined;
                if (this.props.onChange !== undefined)
                  this.props.onChange(this.value);
                this.setState(nState);
              }}
            >
              <span style={{ transform: 'rotate(45deg)', display: 'block' }}>
                +
              </span>
            </span>
          ) : (
            <></>
          )}
        </span>
        <textarea
          name="mlstring-editor-compact-textarea"
          rows={this.state.lines}
          ref={this.compactEditRef}
          key={`${this.state.valueVersion}-${this.state.curLanguageIndex}`}
          defaultValue={
            typeof this.state.value === 'string'
              ? (this.state.value as string)
              : this.state.curLanguageIndex === undefined
                ? this.state.value?.default
                : this.state.value.ts[this.state.curLanguageIndex]
          }
          onChange={(event) => {
            const nState = this.state;
            if (nState.curLanguageIndex === undefined) {
              if (typeof nState.value === 'string')
                nState.value = event.currentTarget.value;
              else (nState.value as any).default = event.currentTarget.value;
            } else
              (nState.value as any).ts[this.state.curLanguageIndex!] =
                event.currentTarget.value;
            //this.setState(nState);
            if (this.props.onChange !== undefined)
              this.props.onChange(this.value);
          }}
        />
      </div>
    );
    return ret;
  }
  addNewLanguage() {
    if (this.state.value !== undefined) {
      const nState = this.state;
      if (typeof nState.value !== 'object') {
        (nState.value as any) = {
          default: nState.value,
          ts: {},
        };
      } else {
        nState.value.ts[''] = '';
      }
      nState.curLanguageIndex = '';
      this.setState(nState);
    }
  }
  render(): React.ReactNode {
    if (this.state.viewMode === ViewModeCode.compact)
      return this.renderCompact();
    return (
      <div
        className={`mlstring-editor-container has-caption ${this.props.className}`}
      >
        <div className="caption">{this.props.caption}</div>
        <div className="toolbar">
          <span onClick={this.addNewLanguage.bind(this)}>+</span>
          {this.renderJsonTools()}
        </div>
        <div className="mlstring-editor-default">
          <textarea
            rows={this.state.lines}
            key={`default-${this.state.valueVersion}`}
            defaultValue={
              typeof this.state.value === 'string'
                ? (this.state.value as string)
                : this.state.value?.default
            }
            onChange={(event) => {
              const nState = this.state;

              if (typeof nState.value === 'object') {
                nState.value.default = event.currentTarget.value;
              } else {
                (nState.value as any) = {
                  default: event.currentTarget.value,
                  ts: {},
                };
              }
              if (this.props.onChange !== undefined)
                this.props.onChange(this.value);
              this.setState(nState);
            }}
          />
        </div>
        {this.state.value !== undefined &&
        (this.state.value as any).ts !== undefined ? (
          new MLString(this.state.value).entries.map(
            (langString: any, idx: any) => (
              <div
                className="mlstring-editor-value"
                key={`${this.state.valueVersion}-${idx}`}
              >
                <div className="mlstring-editor-value-toolbar">
                  <span
                    data-value-index={idx}
                    onClick={(event) => {
                      const index =
                        event.currentTarget.getAttribute('data-value-index');
                      const nState = this.state;
                      (nState.value as any).values.splice(index, 1);
                      if (this.props.onChange !== undefined)
                        this.props.onChange(this.value);
                      this.setState(nState);
                    }}
                  >
                    ✖
                  </span>
                </div>
                <select
                  data-value-index={idx}
                  defaultValue={langString[0]}
                  onChange={(event) => {
                    const index =
                      event.currentTarget.getAttribute('data-value-index');
                    const nState = this.state;
                    if (index) {
                      (nState.value as any).values[index][0] =
                        event.currentTarget.value;
                      if (this.props.onChange !== undefined)
                        this.props.onChange(this.value);
                      this.setState(nState);
                    }
                  }}
                >
                  <option key={-1}></option>
                  {this.languages.map((v, i) => (
                    <option key={i} value={v}>
                      {v}
                    </option>
                  ))}
                </select>
                <input
                  data-value-index={idx}
                  defaultValue={langString[1]}
                  onChange={(event) => {
                    const index =
                      event.currentTarget.getAttribute('data-value-index');
                    const nState = this.state;
                    if (index) {
                      (nState.value as any).values[index][1] =
                        event.currentTarget.value;
                      if (this.props.onChange !== undefined)
                        this.props.onChange(this.value);
                      this.setState(nState);
                    }
                  }}
                ></input>
              </div>
            )
          )
        ) : (
          <></>
        )}
      </div>
    );
  }
}
