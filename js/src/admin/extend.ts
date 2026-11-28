import Extend from 'flarum/common/extenders';
import LiveryBatch from '../common/models/LiveryBatch';
import LiveryPage from './components/LiveryPage';

export default [new Extend.Store().add('livery-batches', LiveryBatch), new Extend.Admin().page(LiveryPage)];
