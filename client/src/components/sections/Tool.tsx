import Proto, { IProtoProps, IProtoState } from '../../proto';
import CleaningJournal from './CleaningJournal';
import Material from './Material';
import StaffBatches from './StaffBatches';
import StaffProducts from './StaffProducts';
import Samples from './Samples';
import Certificates from './Certificates';
import Orders from './StaffOrders';
import StaffMovements from './StaffMovements';
import StaffConversations from './StaffConversations';
import StaffSales from './StaffSales';
import StaffProductionOrders from './StaffProductionOrders';
import StaffReorderPoints from './StaffReorderPoints';
import StaffProcurement from './StaffProcurement';

interface ToolProps extends IProtoProps {
  activeChapter: string;
  objectId?: string;
}

interface ToolState extends IProtoState {}

class Tool extends Proto<ToolProps, ToolState> {
  render() {
    const { activeChapter, objectId, user, companyInfo, currentLocation } =
      this.props;

    return (
      <section className="tool-page" id="tool">
        {activeChapter === 'Cleaning' ? (
          <CleaningJournal user={user} />
        ) : activeChapter === 'Material' ? (
          <Material />
        ) : activeChapter === 'Batches' ? (
          <StaffBatches />
        ) : activeChapter === 'Products' ? (
          <StaffProducts user={user} companyInfo={companyInfo} />
        ) : activeChapter === 'Samples' ? (
          <Samples />
        ) : activeChapter === 'Certificates' ? (
          <Certificates />
        ) : activeChapter === 'Movements' ? (
          <StaffMovements
            user={user}
            companyInfo={companyInfo}
            currentLocation={currentLocation}
          />
        ) : activeChapter === 'Orders' ? (
          <Orders
            objectId={objectId}
            user={user}
            companyInfo={companyInfo}
            currentLocation={currentLocation}
          />
        ) : activeChapter === 'Conversations' ? (
          <StaffConversations
            objectId={objectId}
            user={user}
            companyInfo={companyInfo}
            currentLocation={currentLocation}
          />
        ) : activeChapter === 'Sales' ? (
          <StaffSales
            user={user}
            companyInfo={companyInfo}
            currentLocation={currentLocation}
          />
        ) : activeChapter === 'Production orders' ? (
          <StaffProductionOrders
            user={user}
            companyInfo={companyInfo}
            currentLocation={currentLocation}
          />
        ) : activeChapter === 'Reorder points' ? (
          <StaffReorderPoints
            user={user}
            companyInfo={companyInfo}
            currentLocation={currentLocation}
          />
        ) : activeChapter === 'Procurement plan' ? (
          <StaffProcurement currentLocation={currentLocation} />
        ) : (
          <div className="section-inner tool-page-inner">
            <p className="section-label">Staff</p>
            <h1 className="section-title">{activeChapter}</h1>
            <p className="section-desc">This section is coming soon.</p>
          </div>
        )}
      </section>
    );
  }
}

export default Tool;
