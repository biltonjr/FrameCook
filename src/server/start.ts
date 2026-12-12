import { application } from './app.ts'
const port = Number(process.env.PORT || 3210)
const { app, resume } = application(process.env.FRAMECOOK_HOME || '.framecook', port)
app.listen(port, '127.0.0.1', () => {
  console.log('FrameCook · http://127.0.0.1:' + port)
  void resume()
})
