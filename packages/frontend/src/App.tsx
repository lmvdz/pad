import TealstreetPage from '@/tealstreet-iterator/page'
import { ConfigProvider } from 'antd'

function App() {
  return (
    <ConfigProvider theme={{hashed: false}}>
      <TealstreetPage />
    </ConfigProvider>
  )
}

export default App
