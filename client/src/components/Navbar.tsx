import { I18nContext, type I18nContextValue } from '../i18n/I18nContext';
import Proto, { IProtoProps, IProtoState } from '../proto';

interface NavbarProps extends IProtoProps {
  isToolPage: boolean;
  isStaffUser: boolean;
  basketCount: number;
  activeToolChapter: string;
  onUserClick: () => void;
  onBasketClick: () => void;
  onCustomerClick: () => void;
  onToolClick: () => void;
  onHomeClick: () => void;
  onLocationClick: () => void;
  onToolChapterChange: (chapter: string) => void;
  onLanguageChanged: (newLang: string) => void;
}

interface NavbarState extends IProtoState {}

const LANGUAGE_FLAGS: Record<string, string> = {
  en: '🇬🇧',
  ru: '🇷🇺',
  sr: '🇷🇸',
};

class Navbar extends Proto<NavbarProps, NavbarState> {
  static contextType = I18nContext;
  declare context: I18nContextValue | null;

  scrollTo = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });
  };

  render() {
    const i18n = this.context;
    if (!i18n) {
      throw new Error('Navbar must be used within I18nProvider');
    }

    const { language, languages, setLanguage } = i18n;
    const {
      user,
      companyInfo,
      currentLocation,
      isToolPage,
      isStaffUser,
      basketCount,
      activeToolChapter,
      onUserClick,
      onBasketClick,
      onToolClick,
      onHomeClick,
      onLocationClick,
      onToolChapterChange,
      onLanguageChanged,
    } = this.props;

    const sections = [
      { id: 'home', label: this.ML('Home').toString() },
      { id: 'products', label: this.ML('Products').toString() },
      { id: 'delivery', label: this.ML('Delivery').toString() },
      { id: 'contacts', label: this.ML('Contacts').toString() },
      //Impleme{ id: 'about', label: this.ML('About').toString() },
    ];

    const toolChapters = [
      'Orders',
      'Conversations',
      'Sales',
      'Batches',
      'Movements',
      'Products',
      'Material',
      'Cleaning',
      'Samples',
      'Certificates',
    ];
    const navbarClassName = isToolPage ? 'navbar navbar-tool' : 'navbar';

    return (
      <nav className={navbarClassName}>
        <div className="navbar-brand">
          <img
            className="navbar-brand-logo"
            src="/assets/brand/logos/logo.png"
            alt="DolceForte"
          />
          <span className="navbar-brand-text">DolceForte</span>
        </div>

        {isToolPage ? (
          <div className="navbar-tool-center" aria-live="polite">
            <span className="navbar-tool-badge">Staff Area</span>
            <ul className="navbar-tool-links" aria-label="Tool chapters">
              {toolChapters.map((chapter) => (
                <li key={chapter}>
                  <button
                    className={`nav-link nav-link-tool-chapter${activeToolChapter === chapter ? ' active' : ''}`}
                    type="button"
                    onClick={() => onToolChapterChange(chapter)}
                  >
                    {chapter}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <ul className="navbar-links">
            {sections.map(({ id, label }) => (
              <li key={id}>
                <button className="nav-link" onClick={() => this.scrollTo(id)}>
                  {label}
                </button>
              </li>
            ))}
            {user && !isToolPage && (
              <button className="nav-link" onClick={this.props.onCustomerClick}>
                {this.ML('Conversations').toString()}
              </button>
            )}
          </ul>
        )}

        <div className="navbar-right">
          {companyInfo && companyInfo?.locations.length > 1 ? (
            <button
              className="location-btn"
              type="button"
              aria-label={`${this.ML('Change location').toString()}: ${companyInfo.locations.find((location) => location.id === currentLocation)?.name ?? this.ML('Select location').toString()}`}
              title={this.ML('Change location').toString()}
              onClick={onLocationClick}
            >
              <span aria-hidden="true">📍</span>
              <span className="location-btn-name">
                {companyInfo.locations.find(
                  (location) => location.id === currentLocation
                )?.name ?? this.ML('Select location').toString()}
              </span>
            </button>
          ) : null}
          {!isToolPage && (
            <button
              className="basket-btn"
              aria-label={this.ML('Basket').toString()}
              onClick={onBasketClick}
            >
              🛒
              {basketCount > 0 && (
                <span className="basket-badge">{basketCount}</span>
              )}
            </button>
          )}
          <label className="language-select-wrap">
            <span className="language-label">
              {this.ML('Language').toString()}:
            </span>
            <select
              className="language-select"
              name="language-select"
              autoComplete="off"
              value={language}
              onChange={(e) => {
                onLanguageChanged(e.target.value);
                return setLanguage(e.target.value);
              }}
              aria-label={this.ML('Language').toString()}
            >
              {languages.map((code) => (
                <option key={code} value={code}>
                  {LANGUAGE_FLAGS[code] ?? '🌐'}
                </option>
              ))}
            </select>
          </label>
          {isToolPage ? (
            <button
              className="nav-link nav-link-accent nav-home-btn"
              onClick={onHomeClick}
            >
              {this.ML('Home').toString()}
            </button>
          ) : (
            isStaffUser && (
              <button className="nav-link" onClick={onToolClick}>
                {this.ML('Tool').toString()}
              </button>
            )
          )}
          {isStaffUser && (
            <button className="nav-link"
              onClick={()=> window.location.reload()}
            >Reload</button>
          )}
          {user && (
            <button className="nav-user-button" onClick={onUserClick}>
              <span className="nav-user">
                {this.ML('Hi').toString()}, {user.name}
              </span>
            </button>
          )}
        </div>
      </nav>
    );
  }
}

export default Navbar;
