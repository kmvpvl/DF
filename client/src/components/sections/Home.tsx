import Proto, { IProtoState, type IProtoProps } from '../../proto';
import PushNotificationControl from '../PushNotificationControl';
import { UsingRules } from '../usingRules/usingRules';

interface HomeProps extends IProtoProps {
  onLegalEntityCtaClick: () => void;
  onCtaClick: ()=>void;
  userEntityType: 'INDIVIDUAL' | 'LEGAL_ENTITY' | null;
  isLoggedIn: boolean;
  isPushSubscribed: boolean;
  onPushSubscribe: () => void | Promise<void>;
  onPushUnsubscribe: () => void | Promise<void>;
}

interface HomeState extends IProtoState {
  showRules?: boolean;
}

class Home extends Proto<HomeProps, HomeState> {
  scrollTo = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });
  };

  handleFreeTestBatchClick = () => {
    window.localStorage.setItem(
      'dolceforte.contactRequestType',
      'FREE_TEST_BATCH'
    );
    this.scrollTo('contacts');
  };

  render() {
    const i18n = this.context;
    if (!i18n) {
      throw new Error('Home must be used within I18nProvider');
    }

    return (
      <div id="home" className="hero">
        <p className="section-label">
          {this.ML(
            'Production of Italian and Russian desserts, cheese and cottage cheese'
          ).toString()}
        </p>
        <h1 className="hero-title">
          {this.ML('Crafted with').toString()}{' '}
          <span>{this.ML('Love').toString()}</span>,
          <br />
          {this.ML('Baked to Perfection').toString()}
        </h1>
        <p className="hero-subtitle">
          {this.ML(
            'We produce desserts and cheeses for end consumers, stores, restaurants and catering. Delivery to Pančevo, Belgrade and surrounding areas'
          ).toString()}
        </p>
        <div className="hero-cta">
          <button
            className="btn-primary"
            onClick={() => this.scrollTo('products')}
          >
            {this.ML('Shop Now').toString()}
          </button>
          {!this.props.user && (
            <button
              className="btn-primary"
              onClick={this.props.onCtaClick}
            >
              {this.ML(
                'Login or register to ask the questions'
              ).toString()}
            </button>
          )}
          {false && this.props.userEntityType !== 'LEGAL_ENTITY' && (
            <button
              className="btn-primary"
              onClick={this.props.onLegalEntityCtaClick}
            >
              {this.ML(
                'Login as a legal entity to get great prices'
              ).toString()}
            </button>
          )}
          <button
            className="btn-primary"
            onClick={this.handleFreeTestBatchClick}
          >
            {this.ML('Order a test batch for free').toString()}
          </button>
          <button
            className="btn-primary"
            onClick={() => this.setState({ showRules: !this.state.showRules })}
          >
            {this.ML(
              'Terms of use, payment methods, and refund procedures'
            ).toString()}
          </button>
          {this.props.isLoggedIn && (
            <PushNotificationControl
              isSubscribed={this.props.isPushSubscribed}
              onSubscribe={this.props.onPushSubscribe}
              onUnsubscribe={this.props.onPushUnsubscribe}
            />
          )}
          {/*<button
            className="btn-outline"
            onClick={() => this.scrollTo('about')}
          >
            {this.ML('Our Story').toString()}
          </button>*/}
        </div>
        {this.state.showRules && (
          <UsingRules onClose={() => this.setState({ showRules: false })} />
        )}
      </div>
    );
  }
}

export default Home;
