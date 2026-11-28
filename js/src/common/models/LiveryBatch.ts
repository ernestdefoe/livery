import Model from 'flarum/common/Model';

/** One "color every tag" change that can still be undone (type `livery-batches`). */
export default class LiveryBatch extends Model {
  createdAt() {
    return Model.attribute<Date, string>('createdAt', Model.transformDate).call(this);
  }

  tagCount() {
    return Model.attribute<number>('tagCount').call(this);
  }
}
