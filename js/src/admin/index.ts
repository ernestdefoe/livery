import app from 'flarum/admin/app';
import addTagFields from './addTagFields';

export { default as extend } from './extend';

app.initializers.add('ernestdefoe-livery', () => {
  addTagFields();
});
