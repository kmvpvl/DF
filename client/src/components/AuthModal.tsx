import React from 'react';
import {} from '../App';
import { I18nContext, type I18nContextValue } from '../i18n/I18nContext';
import { User } from '../proto';

const API_URL = `${import.meta.env.VITE_API_BASE_URL}/graphql`;

interface AuthModalProps {
  onSuccess: (user: User) => void;
  onClose: () => void;
  pendingProductName: string | null;
  initialTab?: Tab;
  initialSignupEntityType?: 'INDIVIDUAL' | 'LEGAL_ENTITY';
  editingUser?: User | null;
  passwordResetToken?: string | null;
  language: string;
}

type Tab = 'login' | 'signup' | 'forgot' | 'reset';

interface AuthModalState {
  tab: Tab;
  loading: boolean;
  error: string | null;
  notice: string | null;
  loginEmail: string;
  loginPassword: string;
  recoveryEmail: string;
  resetPassword: string;
  resetPasswordConfirmation: string;
  signupName: string;
  signupFullName: string;
  signupEntityType: 'INDIVIDUAL' | 'LEGAL_ENTITY';
  signupPib: string;
  signupMbr: string;
  signupAccount: string;
  signupBank: string;
  signupEmail: string;
  signupPhone: string;
  signupPassword: string;
  signupDeliveryAddress?: string | null;
  signupPushSubscription?: object | null;
}

async function gql<T>(
  query: string,
  variables: Record<string, unknown>
): Promise<T> {
  const res = await fetch(API_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ query, variables }),
  });
  const json = await res.json();
  if (json.errors?.length) throw new Error(json.errors[0].message);
  return json.data as T;
}

const LOGIN_MUTATION = `
  mutation Login($email: String!, $password: String!, $lang: String) {
    login(email: $email, password: $password, lang: $lang) {
      id name fullName staffAccess entityType email phone pib mbr account bank deliveryAddress pushSubscription
      courier { id baseLocation maxDeliveryRadiusKm isAvailable }
    }
  }
`;

const SIGNUP_MUTATION = `
  mutation CreateUser($input: CreateUserInput!) {
    createUser(input: $input) {
      id name fullName staffAccess entityType email phone pib mbr account bank deliveryAddress pushSubscription
      courier { id baseLocation maxDeliveryRadiusKm isAvailable }
    }
  }
`;

const UPDATE_SESSION_USER_MUTATION = `
  mutation UpdateSessionUser($input: UpdateSessionUserInput!) {
    updateSessionUser(input: $input) {
      id name fullName staffAccess entityType email phone pib mbr account bank deliveryAddress pushSubscription
      courier { id baseLocation maxDeliveryRadiusKm isAvailable }
    }
  }
`;

const REQUEST_PASSWORD_RESET_MUTATION = `
  mutation RequestPasswordReset($email: String!, $lang: String) {
    requestPasswordReset(email: $email, lang: $lang)
  }
`;

const RESET_PASSWORD_MUTATION = `
  mutation ResetPassword($token: String!, $password: String!) {
    resetPassword(token: $token, password: $password)
  }
`;

class AuthModal extends React.Component<AuthModalProps, AuthModalState> {
  static contextType = I18nContext;
  declare context: I18nContextValue | null;

  componentDidMount() {
    this.applyInitialAuthMode();
  }

  componentDidUpdate(prevProps: AuthModalProps) {
    if (
      prevProps.initialTab !== this.props.initialTab ||
      prevProps.initialSignupEntityType !==
        this.props.initialSignupEntityType ||
      prevProps.editingUser !== this.props.editingUser
    ) {
      this.applyInitialAuthMode();
    }
  }

  private applyInitialAuthMode = () => {
    if (this.props.editingUser) {
      const { editingUser } = this.props;

      this.setState({
        tab: 'signup',
        error: null,
        notice: null,
        signupName: editingUser.name,
        signupFullName: editingUser.fullName,
        signupEntityType: editingUser.entityType,
        signupPib: editingUser.pib ?? '',
        signupMbr: editingUser.mbr ?? '',
        signupAccount: editingUser.account ?? '',
        signupBank: editingUser.bank ?? '',
        signupEmail: editingUser.email,
        signupPhone: editingUser.phone ?? '',
        signupPassword: '',
        signupPushSubscription: editingUser.pushSubscription,
        signupDeliveryAddress: editingUser.deliveryAddress,
      });
      return;
    }

    const tab = this.props.initialTab ?? 'login';
    const signupEntityType = this.props.initialSignupEntityType ?? 'INDIVIDUAL';

    this.setState({
      tab: this.props.passwordResetToken ? 'reset' : tab,
      error: null,
      notice: null,
      signupEntityType,
      signupName: '',
      signupFullName: '',
      signupPib: '',
      signupMbr: '',
      signupAccount: '',
      signupBank: '',
      signupEmail: '',
      signupPhone: '',
      signupPassword: '',
      signupDeliveryAddress: '',
    });
  };

  state: AuthModalState = {
    tab: 'login',
    loading: false,
    error: null,
    notice: null,
    loginEmail: '',
    loginPassword: '',
    recoveryEmail: '',
    resetPassword: '',
    resetPasswordConfirmation: '',
    signupName: '',
    signupFullName: '',
    signupEntityType: 'INDIVIDUAL',
    signupPib: '',
    signupMbr: '',
    signupAccount: '',
    signupBank: '',
    signupEmail: '',
    signupPhone: '',
    signupPassword: '',
    signupDeliveryAddress: '',
  };

  handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    const i18n = this.context;
    if (!i18n) {
      throw new Error('AuthModal must be used within I18nProvider');
    }

    const { onSuccess } = this.props;
    const { dictionary } = i18n;
    const { loginEmail, loginPassword } = this.state;

    this.setState({ error: null, loading: true });
    try {
      const data = await gql<{ login: User }>(LOGIN_MUTATION, {
        email: loginEmail,
        password: loginPassword,
        lang: this.props.language,
      });
      onSuccess(data.login);
    } catch (err: unknown) {
      this.setState({
        error: err instanceof Error ? err.message : dictionary.auth.loginFailed,
      });
    } finally {
      this.setState({ loading: false });
    }
  };

  handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    const i18n = this.context;
    if (!i18n) {
      throw new Error('AuthModal must be used within I18nProvider');
    }

    const { onSuccess } = this.props;
    const { dictionary } = i18n;
    const {
      signupName,
      signupFullName,
      signupEntityType,
      signupPib,
      signupMbr,
      signupAccount,
      signupBank,
      signupEmail,
      signupPhone,
      signupPassword,
      signupDeliveryAddress,
    } = this.state;

    if (
      signupEntityType === 'LEGAL_ENTITY' &&
      (!signupPib.trim() ||
        !signupMbr.trim() ||
        !signupAccount.trim() ||
        !signupBank.trim())
    ) {
      this.setState({
        loading: false,
        error: dictionary.auth.legalEntityFieldsRequired,
      });
      return;
    }

    this.setState({ error: null, loading: true });
    try {
      const data = await gql<{ createUser: User }>(SIGNUP_MUTATION, {
        input: {
          name: signupName,
          fullName: signupFullName,
          entityType: signupEntityType,
          email: signupEmail,
          phone: signupPhone || undefined,
          pib: signupEntityType === 'LEGAL_ENTITY' ? signupPib : undefined,
          mbr: signupEntityType === 'LEGAL_ENTITY' ? signupMbr : undefined,
          account:
            signupEntityType === 'LEGAL_ENTITY' ? signupAccount : undefined,
          bank: signupEntityType === 'LEGAL_ENTITY' ? signupBank : undefined,
          deliveryAddress: signupDeliveryAddress,
          password: signupPassword,
          lang: this.props.language,
        },
      });
      onSuccess(data.createUser);
    } catch (err: unknown) {
      this.setState({
        error:
          err instanceof Error ? err.message : dictionary.auth.signupFailed,
      });
    } finally {
      this.setState({ loading: false });
    }
  };

  handleRequestPasswordReset = async (e: React.FormEvent) => {
    e.preventDefault();
    const i18n = this.context;
    if (!i18n) {
      throw new Error('AuthModal must be used within I18nProvider');
    }

    this.setState({ error: null, notice: null, loading: true });
    try {
      await gql<{ requestPasswordReset: boolean }>(
        REQUEST_PASSWORD_RESET_MUTATION,
        {
          email: this.state.recoveryEmail.trim(),
          lang: this.props.language,
        }
      );
      this.setState({
        notice: i18n.dictionary.auth.passwordResetEmailSent,
      });
    } catch (err: unknown) {
      this.setState({
        error:
          err instanceof Error
            ? err.message
            : i18n.dictionary.auth.passwordResetRequestFailed,
      });
    } finally {
      this.setState({ loading: false });
    }
  };

  handlePasswordReset = async (e: React.FormEvent) => {
    e.preventDefault();
    const i18n = this.context;
    if (!i18n) {
      throw new Error('AuthModal must be used within I18nProvider');
    }
    const token = this.props.passwordResetToken;
    if (!token) {
      this.setState({
        error: i18n.dictionary.auth.passwordResetInvalid,
      });
      return;
    }
    if (this.state.resetPassword !== this.state.resetPasswordConfirmation) {
      this.setState({
        error: i18n.dictionary.auth.passwordsDoNotMatch,
      });
      return;
    }

    this.setState({ error: null, notice: null, loading: true });
    try {
      await gql<{ resetPassword: boolean }>(RESET_PASSWORD_MUTATION, {
        token,
        password: this.state.resetPassword,
      });
      const url = new URL(window.location.href);
      url.searchParams.delete('resetPassword');
      window.history.replaceState(
        {},
        '',
        `${url.pathname}${url.search}${url.hash}`
      );
      this.setState({
        tab: 'login',
        loginEmail: this.state.recoveryEmail,
        loginPassword: '',
        resetPassword: '',
        resetPasswordConfirmation: '',
        notice: i18n.dictionary.auth.passwordResetSuccess,
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : '';
      this.setState({
        error: message.includes('invalid or expired')
          ? i18n.dictionary.auth.passwordResetInvalid
          : message || i18n.dictionary.auth.passwordResetFailed,
      });
    } finally {
      this.setState({ loading: false });
    }
  };

  handleProfileUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    const i18n = this.context;
    if (!i18n) {
      throw new Error('AuthModal must be used within I18nProvider');
    }

    if (!this.props.editingUser) {
      return;
    }

    const { onSuccess } = this.props;
    const { dictionary } = i18n;
    const {
      signupName,
      signupFullName,
      signupEntityType,
      signupPib,
      signupMbr,
      signupAccount,
      signupBank,
      signupEmail,
      signupPhone,
      signupDeliveryAddress,
      signupPushSubscription,
    } = this.state;

    if (
      signupEntityType === 'LEGAL_ENTITY' &&
      (!signupPib.trim() ||
        !signupMbr.trim() ||
        !signupAccount.trim() ||
        !signupBank.trim())
    ) {
      this.setState({
        loading: false,
        error: dictionary.auth.legalEntityFieldsRequired,
      });
      return;
    }

    this.setState({ error: null, loading: true });
    try {
      const data = await gql<{ updateSessionUser: User }>(
        UPDATE_SESSION_USER_MUTATION,
        {
          input: {
            name: signupName,
            fullName: signupFullName,
            entityType: signupEntityType,
            email: signupEmail,
            phone: signupPhone || undefined,
            pib: signupEntityType === 'LEGAL_ENTITY' ? signupPib : null,
            mbr: signupEntityType === 'LEGAL_ENTITY' ? signupMbr : null,
            account: signupEntityType === 'LEGAL_ENTITY' ? signupAccount : null,
            bank: signupEntityType === 'LEGAL_ENTITY' ? signupBank : null,
            deliveryAddress: signupDeliveryAddress ?? null,
            pushSubscription: signupPushSubscription ?? null,
          },
        }
      );

      onSuccess(data.updateSessionUser);
    } catch (err: unknown) {
      this.setState({
        error:
          err instanceof Error ? err.message : dictionary.auth.updateFailed,
      });
    } finally {
      this.setState({ loading: false });
    }
  };

  switchTab = (tab: Tab) => {
    this.setState({ tab, error: null, notice: null });
  };

  render() {
    const i18n = this.context;
    if (!i18n) {
      throw new Error('AuthModal must be used within I18nProvider');
    }

    const { dictionary } = i18n;
    const { onClose, pendingProductName, editingUser } = this.props;
    const {
      tab,
      loading,
      error,
      notice,
      loginEmail,
      loginPassword,
      recoveryEmail,
      resetPassword,
      resetPasswordConfirmation,
      signupName,
      signupFullName,
      signupEntityType,
      signupPib,
      signupMbr,
      signupAccount,
      signupBank,
      signupEmail,
      signupPhone,
      signupPassword,
    } = this.state;

    const isLegalEntity = signupEntityType === 'LEGAL_ENTITY';
    const isEditMode = Boolean(editingUser);

    return (
      <div
        className="modal-overlay"
        onClick={(e) => e.target === e.currentTarget && onClose()}
      >
        <div className="modal" role="dialog" aria-modal="true">
          <div className="modal-header">
            <div className="modal-header-text">
              <h2>
                {isEditMode
                  ? dictionary.auth.editProfile
                  : tab === 'login'
                    ? dictionary.auth.welcomeBack
                    : tab === 'signup'
                      ? dictionary.auth.createAccount
                      : tab === 'forgot'
                        ? dictionary.auth.forgotPassword
                        : dictionary.auth.createNewPassword}
              </h2>
              {isEditMode ? (
                <p>{dictionary.auth.editProfileDescription}</p>
              ) : (
                pendingProductName && (
                  <p>
                    {dictionary.auth.addToBasketPrompt.replace(
                      '{product}',
                      pendingProductName
                    )}
                  </p>
                )
              )}
            </div>
            <button
              className="modal-close"
              onClick={onClose}
              aria-label={dictionary.auth.close}
            >
              ✕
            </button>
          </div>

          {!isEditMode && (tab === 'login' || tab === 'signup') && (
            <div className="modal-tabs">
              <button
                className={`modal-tab ${tab === 'login' ? 'active' : ''}`}
                onClick={() => this.switchTab('login')}
              >
                {dictionary.auth.loginTab}
              </button>
              <button
                className={`modal-tab ${tab === 'signup' ? 'active' : ''}`}
                onClick={() => this.switchTab('signup')}
              >
                {dictionary.auth.signupTab}
              </button>
            </div>
          )}

          {!isEditMode && tab === 'login' ? (
            <form className="modal-form" onSubmit={this.handleLogin}>
              <input
                className="form-input"
                type="email"
                placeholder={dictionary.auth.email}
                value={loginEmail}
                onChange={(e) => this.setState({ loginEmail: e.target.value })}
                required
                autoComplete="email"
              />
              <input
                className="form-input"
                type="password"
                placeholder={dictionary.auth.password}
                value={loginPassword}
                onChange={(e) =>
                  this.setState({ loginPassword: e.target.value })
                }
                required
                autoComplete="current-password"
              />
              {error && <div className="modal-error">{error}</div>}
              {notice && <div className="modal-success">{notice}</div>}
              <button className="btn-primary" type="submit" disabled={loading}>
                {loading
                  ? dictionary.auth.submitLoginLoading
                  : dictionary.auth.submitLogin}
              </button>
              <button
                className="btn-link"
                type="button"
                onClick={() => this.switchTab('forgot')}
              >
                {dictionary.auth.forgotPassword}
              </button>
            </form>
          ) : !isEditMode && tab === 'forgot' ? (
            <form
              className="modal-form"
              onSubmit={this.handleRequestPasswordReset}
            >
              <p>{dictionary.auth.passwordResetInstructions}</p>
              <input
                className="form-input"
                type="email"
                placeholder={dictionary.auth.email}
                value={recoveryEmail}
                onChange={(e) =>
                  this.setState({ recoveryEmail: e.target.value })
                }
                required
                autoComplete="email"
              />
              {error && <div className="modal-error">{error}</div>}
              {notice && <div className="modal-success">{notice}</div>}
              <button className="btn-primary" type="submit" disabled={loading}>
                {loading
                  ? dictionary.auth.passwordResetRequestLoading
                  : dictionary.auth.passwordResetRequest}
              </button>
              <button
                className="btn-link"
                type="button"
                onClick={() => this.switchTab('login')}
              >
                {dictionary.auth.backToLogin}
              </button>
            </form>
          ) : !isEditMode && tab === 'reset' ? (
            <form className="modal-form" onSubmit={this.handlePasswordReset}>
              <p>{dictionary.auth.createNewPassword}</p>
              <input
                className="form-input"
                type="password"
                placeholder={dictionary.auth.newPassword}
                value={resetPassword}
                onChange={(e) =>
                  this.setState({ resetPassword: e.target.value })
                }
                required
                minLength={8}
                autoComplete="new-password"
              />
              <input
                className="form-input"
                type="password"
                placeholder={dictionary.auth.confirmPassword}
                value={resetPasswordConfirmation}
                onChange={(e) =>
                  this.setState({
                    resetPasswordConfirmation: e.target.value,
                  })
                }
                required
                minLength={8}
                autoComplete="new-password"
              />
              {error && <div className="modal-error">{error}</div>}
              <button className="btn-primary" type="submit" disabled={loading}>
                {loading
                  ? dictionary.auth.passwordResetLoading
                  : dictionary.auth.passwordResetSubmit}
              </button>
            </form>
          ) : (
            <form
              className="modal-form"
              onSubmit={
                isEditMode ? this.handleProfileUpdate : this.handleSignup
              }
            >
              <div className="form-row">
                <input
                  className="form-input"
                  type="text"
                  placeholder={dictionary.auth.username}
                  value={signupName}
                  onChange={(e) =>
                    this.setState({ signupName: e.target.value })
                  }
                  required
                />
                <input
                  className="form-input"
                  type="tel"
                  placeholder={dictionary.auth.phoneOptional}
                  value={signupPhone}
                  onChange={(e) =>
                    this.setState({ signupPhone: e.target.value })
                  }
                />
              </div>
              <input
                className="form-input"
                type="text"
                placeholder={dictionary.auth.fullName}
                value={signupFullName}
                onChange={(e) =>
                  this.setState({ signupFullName: e.target.value })
                }
                required
              />
              <select
                className="form-input"
                value={signupEntityType}
                onChange={(e) =>
                  this.setState({
                    signupEntityType: e.target.value as
                      'INDIVIDUAL' | 'LEGAL_ENTITY',
                  })
                }
                aria-label={dictionary.auth.buyerType}
              >
                <option value="INDIVIDUAL">{dictionary.auth.individual}</option>
                <option value="LEGAL_ENTITY">
                  {dictionary.auth.legalEntity}
                </option>
              </select>
              {isLegalEntity && (
                <>
                  <input
                    className="form-input"
                    type="text"
                    placeholder={dictionary.auth.pib}
                    value={signupPib}
                    onChange={(e) =>
                      this.setState({ signupPib: e.target.value })
                    }
                    required={isLegalEntity}
                  />
                  <input
                    className="form-input"
                    type="text"
                    placeholder={dictionary.auth.mbr}
                    value={signupMbr}
                    onChange={(e) =>
                      this.setState({ signupMbr: e.target.value })
                    }
                    required={isLegalEntity}
                  />
                  <input
                    className="form-input"
                    type="text"
                    placeholder={dictionary.auth.account}
                    value={signupAccount}
                    onChange={(e) =>
                      this.setState({ signupAccount: e.target.value })
                    }
                    required={isLegalEntity}
                  />
                  <input
                    className="form-input"
                    type="text"
                    placeholder={dictionary.auth.bank}
                    value={signupBank}
                    onChange={(e) =>
                      this.setState({ signupBank: e.target.value })
                    }
                    required={isLegalEntity}
                  />
                </>
              )}
              <input
                className="form-input"
                type="email"
                placeholder={dictionary.auth.email}
                value={signupEmail}
                onChange={(e) => this.setState({ signupEmail: e.target.value })}
                required
                autoComplete="email"
              />
              {!isEditMode && (
                <input
                  className="form-input"
                  type="password"
                  placeholder={dictionary.auth.password}
                  value={signupPassword}
                  onChange={(e) =>
                    this.setState({ signupPassword: e.target.value })
                  }
                  required
                  autoComplete="new-password"
                  minLength={8}
                />
              )}
              {error && <div className="modal-error">{error}</div>}
              <button className="btn-primary" type="submit" disabled={loading}>
                {isEditMode
                  ? loading
                    ? dictionary.auth.submitProfileUpdateLoading
                    : dictionary.auth.submitProfileUpdate
                  : loading
                    ? dictionary.auth.submitSignupLoading
                    : dictionary.auth.submitSignup}
              </button>
            </form>
          )}
        </div>
      </div>
    );
  }
}

export default AuthModal;
