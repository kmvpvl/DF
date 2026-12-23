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

interface NavbarState extends IProtoState {
  sidebarCollapsed: boolean;
  sidebarOpen: boolean;
}

interface ToolChapterGroup {
  id: 'orders' | 'warehouse' | 'catalog' | 'operations';
  label: string;
  chapters: string[];
}

interface ToolChapterConfig {
  id: string;
  icon: string;
  group: ToolChapterGroup['id'];
}

const TOOL_SIDEBAR_COLLAPSED_KEY = 'dolceforte.staffSidebarCollapsed';

const TOOL_CHAPTER_CONFIG: ToolChapterConfig[] = [
  { id: 'Orders', icon: '🧾', group: 'orders' },
  { id: 'Production orders', icon: '🏭', group: 'orders' },
  { id: 'Reorder points', icon: '📉', group: 'orders' },
  { id: 'Sales', icon: '💳', group: 'orders' },
  { id: 'Movements', icon: '🔄', group: 'warehouse' },
  { id: 'Batches', icon: '🥣', group: 'warehouse' },
  { id: 'Samples', icon: '🧪', group: 'warehouse' },
  { id: 'Certificates', icon: '📄', group: 'warehouse' },
  { id: 'Products', icon: '🍰', group: 'catalog' },
  { id: 'Material', icon: '🧈', group: 'catalog' },
  { id: 'Cleaning', icon: '🧼', group: 'operations' },
  { id: 'Conversations', icon: '💬', group: 'operations' },
];

const TOOL_CHAPTER_GROUPS: ToolChapterGroup[] = [
  { id: 'orders', label: 'Orders', chapters: [] },
  { id: 'warehouse', label: 'Warehouse', chapters: [] },
  { id: 'catalog', label: 'Catalog', chapters: [] },
  { id: 'operations', label: 'Operations', chapters: [] },
];

const LANGUAGE_FLAGS: Record<string, string> = {
  en: '🇬🇧',
  ru: '🇷🇺',
  sr: '🇷🇸',
};

class Navbar extends Proto<NavbarProps, NavbarState> {
  static contextType = I18nContext;
  declare context: I18nContextValue | null;
  state: NavbarState = {
    sidebarCollapsed:
      typeof window !== 'undefined'
        ? window.localStorage.getItem(TOOL_SIDEBAR_COLLAPSED_KEY) === 'true'
        : false,
    sidebarOpen: false,
  };

  componentDidUpdate(_previousProps: NavbarProps, previousState: NavbarState) {
    if (
      previousState.sidebarCollapsed !== this.state.sidebarCollapsed &&
      typeof window !== 'undefined'
    ) {
      window.localStorage.setItem(
        TOOL_SIDEBAR_COLLAPSED_KEY,
        String(this.state.sidebarCollapsed)
      );
    }
  }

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
            <button
              className="staff-menu-toggle"
              type="button"
              aria-expanded={this.state.sidebarOpen}
              aria-controls="staff-sidebar"
              onClick={() =>
                this.setState({ sidebarOpen: !this.state.sidebarOpen })
              }
            >
              <span aria-hidden="true">☰</span>
              <span>{this.ML('Menu').toString()}</span>
            </button>
            <span className="navbar-tool-badge">
              {this.ML(activeToolChapter).toString()}
            </span>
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

        {isToolPage && (
          <>
            {this.state.sidebarOpen && (
              <button
                className="staff-sidebar-backdrop"
                type="button"
                aria-label={this.ML('Close menu').toString()}
                onClick={() => this.setState({ sidebarOpen: false })}
              />
            )}
            <aside
              id="staff-sidebar"
              className={`staff-sidebar${this.state.sidebarCollapsed ? ' collapsed' : ''}${this.state.sidebarOpen ? ' open' : ''}`}
              aria-label={this.ML('Staff navigation').toString()}
            >
              <div className="staff-sidebar-header">
                <span className="staff-sidebar-title">
                  {this.ML('Staff Area').toString()}
                </span>
                <button
                  className="staff-sidebar-collapse"
                  type="button"
                  aria-label={
                    this.state.sidebarCollapsed
                      ? this.ML('Expand menu').toString()
                      : this.ML('Collapse menu').toString()
                  }
                  onClick={() =>
                    this.setState({
                      sidebarCollapsed: !this.state.sidebarCollapsed,
                      sidebarOpen: false,
                    })
                  }
                >
                  <span aria-hidden="true">
                    {this.state.sidebarCollapsed ? '›' : '‹'}
                  </span>
                </button>
              </div>
              <nav className="staff-sidebar-content">
                {TOOL_CHAPTER_GROUPS.map((group) => {
                  const chapters = TOOL_CHAPTER_CONFIG.filter(
                    (chapter) => chapter.group === group.id
                  );
                  return (
                    <section className="staff-sidebar-group" key={group.id}>
                      <h2 className="staff-sidebar-group-title">
                        {this.ML(group.label).toString()}
                      </h2>
                      <ul>
                        {chapters.map((chapter) => (
                          <li key={chapter.id}>
                            <button
                              className={`staff-sidebar-link${activeToolChapter === chapter.id ? ' active' : ''}`}
                              type="button"
                              title={
                                this.state.sidebarCollapsed
                                  ? this.ML(chapter.id).toString()
                                  : undefined
                              }
                              aria-current={
                                activeToolChapter === chapter.id
                                  ? 'page'
                                  : undefined
                              }
                              onClick={() => {
                                onToolChapterChange(chapter.id);
                                this.setState({ sidebarOpen: false });
                              }}
                            >
                              <span
                                className="staff-sidebar-icon"
                                aria-hidden="true"
                              >
                                {chapter.icon}
                              </span>
                              <span className="staff-sidebar-label">
                                {this.ML(chapter.id).toString()}
                              </span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    </section>
                  );
                })}
              </nav>
            </aside>
          </>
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
